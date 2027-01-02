//! Native helper for the window-privacy Phoenix plugin.
//!
//! Windows only allows a process to call `SetWindowDisplayAffinity` on its own
//! windows. This DLL runs inside Discord (loaded through `phoenix.native`),
//! lists top-level windows, and for a window owned by another process injects
//! this same DLL there and calls the exported worker on the selected HWND.
//!
//! Exports:
//! - `sunbird_native_init` / `sunbird_native_unload` (Phoenix native ABI)
//! - `list`, `apply`, `clear` (Phoenix `phoenix.native.call` methods)
//! - `window_privacy_worker` (called in the target process)

#![allow(non_snake_case)]

use std::{
   collections::BTreeSet,
   ffi::{c_void, OsString},
   os::windows::ffi::{OsStrExt, OsStringExt},
   path::{Path, PathBuf},
   ptr,
   slice,
   sync::Mutex,
   time::Duration,
};

type Handle = *mut c_void;
type Hwnd = *mut c_void;
type Reply = unsafe extern "C" fn(slot: *mut c_void, bytes: *const u8, len: usize);

const WDA_NONE: u32 = 0x00000000;
const WDA_EXCLUDEFROMCAPTURE: u32 = 0x00000011;

const PROCESS_CREATE_THREAD: u32 = 0x0002;
const PROCESS_VM_OPERATION: u32 = 0x0008;
const PROCESS_VM_READ: u32 = 0x0010;
const PROCESS_VM_WRITE: u32 = 0x0020;
const PROCESS_QUERY_INFORMATION: u32 = 0x0400;
const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
const SYNCHRONIZE: u32 = 0x00100000;

const MEM_COMMIT: u32 = 0x00001000;
const MEM_RESERVE: u32 = 0x00002000;
const MEM_RELEASE: u32 = 0x00008000;
const PAGE_READWRITE: u32 = 0x04;

const WAIT_OBJECT_0: u32 = 0x00000000;
const WAIT_TIMEOUT: u32 = 0x00000102;
const TH32CS_SNAPMODULE: u32 = 0x00000008;
const TH32CS_SNAPMODULE32: u32 = 0x00000010;
const GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS: u32 = 0x00000004;
const GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT: u32 = 0x00000002;
const GWL_EXSTYLE: i32 = -20;
const WS_EX_TOOLWINDOW: isize = 0x00000080;
const DWMWA_CLOAKED: u32 = 14;

const ERROR_ACCESS_DENIED: u32 = 5;
const ERROR_INVALID_WINDOW_HANDLE: u32 = 1400;
const ERROR_NOT_SUPPORTED: u32 = 50;
const ERROR_BAD_LENGTH: u32 = 24;

#[repr(C)]
pub struct WorkerParams {
   hwnd:     usize,
   affinity: u32,
   ok:       u32,
   error:    u32,
   _pad:     u32,
}

#[repr(C)]
struct ModuleEntry32W {
   dwSize:        u32,
   th32ModuleID:  u32,
   th32ProcessID: u32,
   GlblcntUsage:  u32,
   ProccntUsage:  u32,
   modBaseAddr:   *mut u8,
   modBaseSize:   u32,
   hModule:       Handle,
   szModule:      [u16; 256],
   szExePath:     [u16; 260],
}

#[repr(C)]
struct ProcessEntry32W {
   dwSize:              u32,
   cntUsage:            u32,
   th32ProcessID:       u32,
   th32DefaultHeapID:   usize,
   th32ModuleID:        u32,
   cntThreads:          u32,
   th32ParentProcessID: u32,
   pcPriClassBase:      i32,
   dwFlags:             u32,
   szExeFile:           [u16; 260],
}

#[link(name = "kernel32")]
unsafe extern "system" {
   fn GetCurrentProcessId() -> u32;
   fn GetLastError() -> u32;
   fn OpenProcess(access: u32, inherit: i32, pid: u32) -> Handle;
   fn CloseHandle(handle: Handle) -> i32;
   fn VirtualAllocEx(process: Handle, address: *const c_void, size: usize, kind: u32, protect: u32) -> *mut c_void;
   fn VirtualFreeEx(process: Handle, address: *mut c_void, size: usize, kind: u32) -> i32;
   fn WriteProcessMemory(process: Handle, base: *mut c_void, buffer: *const c_void, size: usize, written: *mut usize) -> i32;
   fn ReadProcessMemory(process: Handle, base: *const c_void, buffer: *mut c_void, size: usize, read: *mut usize) -> i32;
   fn CreateRemoteThread(process: Handle, attrs: *const c_void, stack: usize, start: *mut c_void, param: *mut c_void, flags: u32, tid: *mut u32) -> Handle;
   fn WaitForSingleObject(handle: Handle, milliseconds: u32) -> u32;
   fn GetExitCodeThread(thread: Handle, code: *mut u32) -> i32;
   fn GetModuleHandleExW(flags: u32, name: *const u16, module: *mut *mut c_void) -> i32;
   fn GetModuleFileNameW(module: *mut c_void, name: *mut u16, size: u32) -> u32;
   fn LoadLibraryW(name: *const u16) -> *mut c_void;
   fn CreateToolhelp32Snapshot(flags: u32, pid: u32) -> Handle;
   fn Module32FirstW(snapshot: Handle, entry: *mut ModuleEntry32W) -> i32;
   fn Module32NextW(snapshot: Handle, entry: *mut ModuleEntry32W) -> i32;
   fn Process32FirstW(snapshot: Handle, entry: *mut ProcessEntry32W) -> i32;
   fn Process32NextW(snapshot: Handle, entry: *mut ProcessEntry32W) -> i32;
   fn IsWow64Process(process: Handle, wow64: *mut i32) -> i32;
   fn QueryFullProcessImageNameW(process: Handle, flags: u32, name: *mut u16, size: *mut u32) -> i32;
}

#[link(name = "user32")]
unsafe extern "system" {
   fn EnumWindows(callback: unsafe extern "system" fn(Hwnd, isize) -> i32, lparam: isize) -> i32;
   fn IsWindow(hwnd: Hwnd) -> i32;
   fn IsWindowVisible(hwnd: Hwnd) -> i32;
   fn GetWindowTextLengthW(hwnd: Hwnd) -> i32;
   fn GetWindowTextW(hwnd: Hwnd, text: *mut u16, max: i32) -> i32;
   fn GetClassNameW(hwnd: Hwnd, text: *mut u16, max: i32) -> i32;
   fn GetWindowThreadProcessId(hwnd: Hwnd, pid: *mut u32) -> u32;
   fn GetWindowLongPtrW(hwnd: Hwnd, index: i32) -> isize;
   fn SetWindowDisplayAffinity(hwnd: Hwnd, affinity: u32) -> i32;
   fn GetWindowDisplayAffinity(hwnd: Hwnd, affinity: *mut u32) -> i32;
}

#[link(name = "dwmapi")]
unsafe extern "system" {
   fn DwmGetWindowAttribute(hwnd: Hwnd, attr: u32, value: *mut c_void, size: u32) -> i32;
}

static TRACKED: Mutex<BTreeSet<usize>> = Mutex::new(BTreeSet::new());

fn tracked() -> std::sync::MutexGuard<'static, BTreeSet<usize>> {
   TRACKED.lock().unwrap_or_else(std::sync::PoisonError::into_inner)
}

unsafe fn wide_to_string(buf: &[u16], len: usize) -> String {
   String::from_utf16_lossy(&buf[..len.min(buf.len())])
}

fn escape(value: &str) -> String {
   let mut out = String::with_capacity(value.len());
   for ch in value.chars() {
      match ch {
         '\\' => out.push_str("\\\\"),
         '\t' => out.push_str("\\t"),
         '\n' => out.push_str("\\n"),
         '\r' => out.push_str("\\r"),
         other => out.push(other),
      }
   }
   out
}

fn wide_trim(buf: &[u16]) -> &[u16] {
   let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
   &buf[..end]
}

fn wide_eq_ignore_case(a: &[u16], b: &[u16]) -> bool {
   let a = wide_trim(a);
   let b = wide_trim(b);
   a.len() == b.len()
      && a.iter().zip(b).all(|(&x, &y)| {
         let x = if (b'A' as u16..=b'Z' as u16).contains(&x) { x + 32 } else { x };
         let y = if (b'A' as u16..=b'Z' as u16).contains(&y) { y + 32 } else { y };
         x == y
      })
}

/// Runs in the target process. Applies the requested affinity to one HWND,
/// writes the result back into the shared parameter block, and returns 1 on
/// success. Kept free of allocations and Rust panics on purpose.
#[no_mangle]
pub unsafe extern "system" fn window_privacy_worker(params: *mut WorkerParams) -> u32 {
   if params.is_null() {
      return 0;
   }
   let hwnd = ptr::read_volatile(&raw const (*params).hwnd) as Hwnd;
   let affinity = ptr::read_volatile(&raw const (*params).affinity);
   let ok = SetWindowDisplayAffinity(hwnd, affinity);
   let err = if ok == 0 { GetLastError() } else { 0 };
   ptr::write_volatile(&raw mut (*params).ok, if ok != 0 { 1 } else { 0 });
   ptr::write_volatile(&raw mut (*params).error, err);
   if ok != 0 { 1 } else { 0 }
}

fn module_file_name(path: &[u16]) -> Vec<u16> {
   let trimmed = wide_trim(path);
   let name_start = trimmed
      .iter()
      .rposition(|&c| c == '\\' as u16 || c == '/' as u16)
      .map_or(0, |index| index + 1);
   trimmed[name_start..].to_vec()
}

unsafe fn own_module() -> Result<(Vec<u16>, Vec<u16>, usize), (u32, String)> {
   let mut module: *mut c_void = ptr::null_mut();
   let address = window_privacy_worker as *const () as *const u16;
   let ok = GetModuleHandleExW(
      GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS | GET_MODULE_HANDLE_EX_FLAG_UNCHANGED_REFCOUNT,
      address,
      &mut module,
   );
   if ok == 0 {
      let err = GetLastError();
      return Err((err, format!("GetModuleHandleExW failed ({err})")));
   }
   let mut buf = vec![0u16; 32768];
   let len = GetModuleFileNameW(module, buf.as_mut_ptr(), buf.len() as u32);
   if len == 0 || len as usize >= buf.len() {
      let err = GetLastError();
      return Err((err, format!("GetModuleFileNameW failed ({err})")));
   }
   let path = buf[..len as usize].to_vec();
   let file = module_file_name(&path);
   Ok((path, file, module as usize))
}

/// Some processes refuse to load libraries whose file name looks like a
/// long hexadecimal hash, and Phoenix's native cache names libraries by their
/// SHA-256. Stage an identically named copy under a friendly file name beside
/// the cache file so remote injection can use that path instead.
fn injection_module(path: &[u16], file: &[u16]) -> Result<(Vec<u16>, Vec<u16>), (u32, String)> {
   let file_name = String::from_utf16_lossy(file);
   let lower = file_name.to_ascii_lowercase();
   let stem = lower.strip_suffix(".dll").unwrap_or(&lower);
   if stem.len() < 16 || !stem.bytes().all(|b| b.is_ascii_hexdigit()) {
      return Ok((path.to_vec(), file.to_vec()));
   }

   let own_path = PathBuf::from(OsString::from_wide(path));
   let Some(dir) = own_path.parent() else {
      return Ok((path.to_vec(), file.to_vec()));
   };
   let friendly_name = format!("window-privacy-helper-{}.dll", &stem[..16]);
   let friendly_path = dir.join(&friendly_name);
   let current_len = std::fs::metadata(&own_path).ok().map(|meta| meta.len());
   let staged = current_len.is_some_and(|len| {
      std::fs::metadata(&friendly_path).ok().is_some_and(|meta| meta.len() == len)
   });
   if !staged {
      let temp_path = dir.join(format!("{friendly_name}.{}.tmp", std::process::id()));
      let copy = std::fs::copy(&own_path, &temp_path)
         .map_err(|err| (err.raw_os_error().unwrap_or(1) as u32, format!("Could not stage the helper copy ({err}).")))?;
      if copy != current_len.unwrap_or(copy) {
         let _ = std::fs::remove_file(&temp_path);
         return Err((1, "Could not stage the helper copy (size mismatch).".to_owned()));
      }
      if let Err(err) = std::fs::rename(&temp_path, &friendly_path) {
         let _ = std::fs::remove_file(&temp_path);
         return Err((err.raw_os_error().unwrap_or(1) as u32, format!("Could not stage the helper copy ({err}).")));
      }
   }
   let wide_path = friendly_path.as_os_str().encode_wide().collect();
   let wide_file = friendly_name.encode_utf16().collect();
   Ok((wide_path, wide_file))
}

unsafe fn find_remote_module(pid: u32, file: &[u16]) -> Option<usize> {
   for attempt in 0..8 {
      let snapshot = CreateToolhelp32Snapshot(TH32CS_SNAPMODULE | TH32CS_SNAPMODULE32, pid);
      if snapshot == !0usize as Handle {
         let err = GetLastError();
         if err == ERROR_BAD_LENGTH && attempt < 7 {
            std::thread::sleep(Duration::from_millis(20));
            continue;
         }
         return None;
      }
      let mut entry: ModuleEntry32W = std::mem::zeroed();
      entry.dwSize = std::mem::size_of::<ModuleEntry32W>() as u32;
      let mut found = None;
      let mut ok = Module32FirstW(snapshot, &mut entry);
      while ok != 0 {
         if wide_eq_ignore_case(&entry.szModule, file) {
            found = Some(entry.modBaseAddr as usize);
            break;
         }
         ok = Module32NextW(snapshot, &mut entry);
      }
      CloseHandle(snapshot);
      if found.is_some() {
         return found;
      }
      if attempt < 7 {
         std::thread::sleep(Duration::from_millis(20));
      }
   }
   None
}

unsafe fn run_remote_thread(process: Handle, start: *mut c_void, param: *mut c_void) -> Result<u32, (u32, String)> {
   let thread = CreateRemoteThread(process, ptr::null(), 0, start, param, 0, ptr::null_mut());
   if thread.is_null() {
      let err = GetLastError();
      return Err((err, describe_error(err)));
   }
   let wait = WaitForSingleObject(thread, 10000);
   let mut code: u32 = 0;
   let got_code = if wait == WAIT_OBJECT_0 {
      GetExitCodeThread(thread, &mut code)
   } else if wait == WAIT_TIMEOUT {
      CloseHandle(thread);
      return Err((1460, "Timed out waiting for the target process".to_owned()));
   } else {
      let err = GetLastError();
      CloseHandle(thread);
      return Err((err, format!("Waiting for the target process failed ({err})")));
   };
   let err = if got_code == 0 { GetLastError() } else { 0 };
   CloseHandle(thread);
   if got_code == 0 {
      return Err((err, format!("GetExitCodeThread failed ({err})")));
   }
   Ok(code)
}

fn describe_error(code: u32) -> String {
   match code {
      ERROR_ACCESS_DENIED => "Access denied. If the window belongs to an elevated app, run Discord as administrator.".to_owned(),
      ERROR_NOT_SUPPORTED => "32-bit target processes are not supported by this x64 helper.".to_owned(),
      ERROR_INVALID_WINDOW_HANDLE => "Window no longer exists.".to_owned(),
      87 => "Invalid parameter (the window may not support capture exclusion).".to_owned(),
      1460 => "Timed out waiting for the target process.".to_owned(),
      other => format!("Windows error {other}"),
   }
}

unsafe fn set_affinity_local(hwnd: Hwnd, affinity: u32) -> Result<(), (u32, String)> {
   let ok = SetWindowDisplayAffinity(hwnd, affinity);
   if ok != 0 {
      Ok(())
   } else {
      let err = GetLastError();
      Err((err, describe_error(err)))
   }
}

unsafe fn set_affinity_remote(pid: u32, hwnd: Hwnd, affinity: u32) -> Result<(), (u32, String)> {
   let access = PROCESS_CREATE_THREAD
      | PROCESS_VM_OPERATION
      | PROCESS_VM_READ
      | PROCESS_VM_WRITE
      | PROCESS_QUERY_INFORMATION
      | PROCESS_QUERY_LIMITED_INFORMATION
      | SYNCHRONIZE;
   let process = OpenProcess(access, 0, pid);
   if process.is_null() {
      let err = GetLastError();
      return Err((err, describe_error(err)));
   }
   let result = (|| -> Result<(), (u32, String)> {
      let mut wow64: i32 = 0;
      if IsWow64Process(process, &mut wow64) == 0 {
         let err = GetLastError();
         return Err((err, format!("Could not inspect the target process ({err})")));
      }
      if wow64 != 0 {
         return Err((ERROR_NOT_SUPPORTED, describe_error(ERROR_NOT_SUPPORTED)));
      }

      let (own_path, own_file, local_base) = own_module()?;
      let (path, file) = injection_module(&own_path, &own_file)?;
      let mut path_wide = path.clone();
      path_wide.push(0);
      let path_bytes = path_wide.len() * 2;
      let param_offset = 2048usize;
      let allocation_size = 4096usize;
      if path_bytes > param_offset {
         return Err((206, "Native library path is too long.".to_owned()));
      }

      let remote = VirtualAllocEx(process, ptr::null(), allocation_size, MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE);
      if remote.is_null() {
         let err = GetLastError();
         return Err((err, describe_error(err)));
      }
      let cleanup = |remote: *mut c_void| {
         VirtualFreeEx(process, remote, 0, MEM_RELEASE);
      };

      let mut written = 0usize;
      if WriteProcessMemory(process, remote, path_wide.as_ptr().cast(), path_bytes, &mut written) == 0 || written != path_bytes {
         let err = GetLastError();
         cleanup(remote);
         return Err((err, format!("Could not write into the target process ({err})")));
      }

      let load_start = LoadLibraryW as *const () as *mut c_void;
      let load_code = match run_remote_thread(process, load_start, remote) {
         Ok(code) => code,
         Err(err) => {
            cleanup(remote);
            return Err(err);
         }
      };
      if load_code == 0 {
         cleanup(remote);
         return Err((126, "The helper could not be loaded into the target process; the app may block injected libraries.".to_owned()));
      }

      let Some(remote_base) = find_remote_module(pid, &file) else {
         cleanup(remote);
         return Err((126, "The helper loaded but its module could not be found in the target process.".to_owned()));
      };
      let local_addr = window_privacy_worker as *const () as usize;
      let Some(offset) = local_addr.checked_sub(local_base) else {
         cleanup(remote);
         return Err((1, "Could not locate the worker export.".to_owned()));
      };
      let remote_worker = remote_base.wrapping_add(offset) as *mut c_void;

      let params = WorkerParams {
         hwnd: hwnd as usize,
         affinity,
         ok: 0,
         error: 0,
         _pad: 0,
      };
      let params_remote = unsafe { remote.cast::<u8>().add(param_offset) };
      let params_bytes = slice::from_raw_parts((&params as *const WorkerParams).cast::<u8>(), std::mem::size_of::<WorkerParams>());
      written = 0;
      if WriteProcessMemory(process, params_remote.cast(), params_bytes.as_ptr().cast(), params_bytes.len(), &mut written) == 0
         || written != params_bytes.len()
      {
         let err = GetLastError();
         cleanup(remote);
         return Err((err, format!("Could not write into the target process ({err})")));
      }

      if let Err(err) = run_remote_thread(process, remote_worker, params_remote.cast()) {
         cleanup(remote);
         return Err(err);
      }

      let mut out: WorkerParams = std::mem::zeroed();
      let mut read = 0usize;
      if ReadProcessMemory(process, params_remote.cast(), (&mut out as *mut WorkerParams).cast(), std::mem::size_of::<WorkerParams>(), &mut read) == 0
         || read != std::mem::size_of::<WorkerParams>()
      {
         let err = GetLastError();
         cleanup(remote);
         return Err((err, format!("Could not read the result from the target process ({err})")));
      }
      cleanup(remote);
      if out.ok != 0 {
         Ok(())
      } else {
         let err = if out.error == 0 { 1 } else { out.error };
         Err((err, describe_error(err)))
      }
   })();
   CloseHandle(process);
   result
}

unsafe fn set_affinity(hwnd: Hwnd, affinity: u32) -> Result<(), (u32, String)> {
   if IsWindow(hwnd) == 0 {
      return Err((ERROR_INVALID_WINDOW_HANDLE, describe_error(ERROR_INVALID_WINDOW_HANDLE)));
   }
   let mut pid: u32 = 0;
   GetWindowThreadProcessId(hwnd, &mut pid);
   if pid == 0 {
      return Err((ERROR_INVALID_WINDOW_HANDLE, describe_error(ERROR_INVALID_WINDOW_HANDLE)));
   }
   if pid == GetCurrentProcessId() {
      set_affinity_local(hwnd, affinity)
   } else {
      set_affinity_remote(pid, hwnd, affinity)
   }
}

struct WindowRow {
   hwnd:     usize,
   pid:      u32,
   excluded: bool,
   tracked:  bool,
   affinity: u32,
   exe:      String,
   class:    String,
   title:    String,
}

unsafe fn process_exe(pid: u32) -> String {
   let process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
   if process.is_null() {
      return String::new();
   }
   let mut buf = vec![0u16; 1024];
   let mut size = buf.len() as u32;
   let ok = QueryFullProcessImageNameW(process, 0, buf.as_mut_ptr(), &mut size);
   CloseHandle(process);
   if ok == 0 || size == 0 {
      return String::new();
   }
   let full = String::from_utf16_lossy(&buf[..size as usize]);
   Path::new(&full)
      .file_name()
      .and_then(|name| name.to_str())
      .unwrap_or("")
      .to_owned()
}

unsafe fn current_thread_process(pid: u32) -> String {
   let snapshot = CreateToolhelp32Snapshot(0x00000002, pid); // TH32CS_SNAPPROCESS
   if snapshot == !0usize as Handle {
      return String::new();
   }
   let mut entry: ProcessEntry32W = std::mem::zeroed();
   entry.dwSize = std::mem::size_of::<ProcessEntry32W>() as u32;
   let mut name = String::new();
   if Process32FirstW(snapshot, &mut entry) != 0 {
      loop {
         if entry.th32ProcessID == pid {
            let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
            name = String::from_utf16_lossy(&entry.szExeFile[..len]);
            break;
         }
         if Process32NextW(snapshot, &mut entry) == 0 {
            break;
         }
      }
   }
   CloseHandle(snapshot);
   name
}

unsafe fn row_for(hwnd: Hwnd, require_visible: bool) -> Option<WindowRow> {
   if require_visible {
      if IsWindowVisible(hwnd) == 0 {
         return None;
      }
      let mut cloaked: u32 = 0;
      let hresult = DwmGetWindowAttribute(hwnd, DWMWA_CLOAKED, (&mut cloaked as *mut u32).cast(), std::mem::size_of::<u32>() as u32);
      if hresult == 0 && cloaked != 0 {
         return None;
      }
      let exstyle = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
      if exstyle & WS_EX_TOOLWINDOW != 0 {
         return None;
      }
   }

   let mut pid: u32 = 0;
   GetWindowThreadProcessId(hwnd, &mut pid);
   if pid == 0 {
      return None;
   }

   let title_len = GetWindowTextLengthW(hwnd).max(0) as usize;
   let mut title_buf = vec![0u16; title_len + 1];
   let title_copied = GetWindowTextW(hwnd, title_buf.as_mut_ptr(), title_buf.len() as i32).max(0) as usize;
   let title = wide_to_string(&title_buf, title_copied);

   let mut class_buf = [0u16; 256];
   let class_copied = GetClassNameW(hwnd, class_buf.as_mut_ptr(), class_buf.len() as i32).max(0) as usize;
   let class = wide_to_string(&class_buf, class_copied);

   if title.is_empty() && class.is_empty() {
      return None;
   }
   if title.is_empty() && (class == "Progman" || class == "WorkerW" || class == "Shell_TrayWnd" || class == "Shell_SecondaryTrayWnd") {
      return None;
   }

   let mut affinity: u32 = 0;
   let excluded = GetWindowDisplayAffinity(hwnd, &mut affinity) != 0 && affinity != 0;
   let hwnd_usize = hwnd as usize;
   let is_tracked = tracked().contains(&hwnd_usize);
   let exe = {
      let exe = process_exe(pid);
      if exe.is_empty() { current_thread_process(pid) } else { exe }
   };

   Some(WindowRow {
      hwnd: hwnd_usize,
      pid,
      excluded,
      tracked: is_tracked,
      affinity,
      exe,
      class,
      title,
   })
}

unsafe extern "system" fn enum_window_proc(hwnd: Hwnd, lparam: isize) -> i32 {
   let rows = &mut *(lparam as *mut Vec<WindowRow>);
   if let Some(row) = row_for(hwnd, true) {
      rows.push(row);
   }
   1
}

fn list_rows() -> Vec<WindowRow> {
   let mut rows: Vec<WindowRow> = Vec::new();
   unsafe {
      EnumWindows(enum_window_proc, (&mut rows as *mut Vec<WindowRow>) as isize);
      let mut seen: BTreeSet<usize> = rows.iter().map(|row| row.hwnd).collect();
      let tracked_now: Vec<usize> = tracked().iter().copied().collect();
      for hwnd in tracked_now {
         if seen.contains(&hwnd) || IsWindow(hwnd as Hwnd) == 0 {
            continue;
         }
         if let Some(row) = row_for(hwnd as Hwnd, false) {
            seen.insert(hwnd);
            rows.push(row);
         }
      }
   }
   rows.sort_by(|a, b| {
      let a_key = (a.exe.to_ascii_lowercase(), a.title.to_ascii_lowercase(), a.hwnd);
      let b_key = (b.exe.to_ascii_lowercase(), b.title.to_ascii_lowercase(), b.hwnd);
      a_key.cmp(&b_key)
   });
   rows
}

fn render_rows(rows: &[WindowRow]) -> String {
   let mut out = String::new();
   for row in rows {
      out.push_str(&format!(
         "{:x}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\n",
         row.hwnd,
         row.pid,
         u8::from(row.excluded),
         u8::from(row.tracked),
         row.affinity,
         escape(&row.exe),
         escape(&row.class),
         escape(&row.title),
      ));
   }
   out
}

fn parse_hwnd(token: &str) -> Option<usize> {
   let token = token.trim().trim_start_matches("0x").trim_start_matches("0X");
   usize::from_str_radix(token, 16).ok()
}

fn render_result(hwnd: usize, result: &Result<(), (u32, String)>) -> String {
   match result {
      Ok(()) => format!("OK {hwnd:x}\n"),
      Err((code, message)) => format!("ERR {hwnd:x}\t{code}\t{}\n", escape(message)),
   }
}

fn apply_windows(arg: &str) -> String {
   let mut tokens = arg.split_whitespace();
   let Some(mode) = tokens.next() else {
      return "ERR 0\t87\tUsage: exclude|include <hwnd>...\n".to_owned();
   };
   let exclude = match mode {
      "exclude" => true,
      "include" => false,
      _ => return "ERR 0\t87\tUsage: exclude|include <hwnd>...\n".to_owned(),
   };
   let affinity = if exclude { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE };
   let mut out = String::new();
   for token in tokens {
      let Some(hwnd) = parse_hwnd(token) else {
         out.push_str(&format!("ERR {}\t87\tBad window handle\n", escape(token)));
         continue;
      };
      let result = unsafe {
         if exclude {
            set_affinity(hwnd as Hwnd, affinity)
         } else if IsWindow(hwnd as Hwnd) == 0 {
            Ok(())
         } else {
            set_affinity(hwnd as Hwnd, affinity)
         }
      };
      match (&result, exclude) {
         (Ok(()), true) => {
            tracked().insert(hwnd);
         },
         (Ok(()), false) => {
            tracked().remove(&hwnd);
         },
         _ => {},
      }
      out.push_str(&render_result(hwnd, &result));
   }
   out
}

fn clear_tracked() -> String {
   let list: Vec<usize> = tracked().iter().copied().collect();
   let mut out = String::new();
   for hwnd in list {
      let result = unsafe {
         if IsWindow(hwnd as Hwnd) == 0 {
            Ok(())
         } else {
            set_affinity(hwnd as Hwnd, WDA_NONE)
         }
      };
      if result.is_ok() {
         tracked().remove(&hwnd);
      }
      out.push_str(&render_result(hwnd, &result));
   }
   out
}

unsafe fn read_arg<'a>(arg: *const u8, len: usize) -> &'a str {
   if arg.is_null() || len == 0 {
      return "";
   }
   std::str::from_utf8(slice::from_raw_parts(arg, len)).unwrap_or("")
}

unsafe fn reply_text(reply: Reply, slot: *mut c_void, text: String) {
   reply(slot, text.as_ptr(), text.len());
}

#[export_name = "sunbird_native_init"]
pub unsafe extern "C" fn native_init(_api: *const c_void) -> i32 {
   0
}

#[export_name = "sunbird_native_unload"]
pub unsafe extern "C" fn native_unload() {
   let _ = clear_tracked();
}

#[export_name = "list"]
pub unsafe extern "C" fn cmd_list(_arg: *const u8, _len: usize, reply: Reply, slot: *mut c_void) {
   let rows = list_rows();
   reply_text(reply, slot, render_rows(&rows));
}

#[export_name = "apply"]
pub unsafe extern "C" fn cmd_apply(arg: *const u8, len: usize, reply: Reply, slot: *mut c_void) {
   let text = read_arg(arg, len).to_owned();
   reply_text(reply, slot, apply_windows(&text));
}

#[export_name = "clear"]
pub unsafe extern "C" fn cmd_clear(_arg: *const u8, _len: usize, reply: Reply, slot: *mut c_void) {
   reply_text(reply, slot, clear_tracked());
}
