//! Plugin release metadata. Maltbird disables the upstream registry and
//! serves its own plugin catalog through the site.

use std::collections::{
   BTreeMap,
   BTreeSet,
};

use semver::Version;
#[cfg(test)]
use serde::Deserialize;

use crate::update::Listed;
#[cfg(test)]
use crate::{
   repos::Download,
   update::Format,
};

#[cfg(test)]
const ORIGIN: &str = "https://maltsoup.github.io/maltbird";

#[cfg(test)]
#[derive(Deserialize)]
struct Index {
   schema:  u32,
   #[serde(rename = "min-sunbird")]
   minimum: String,
   plugins: Vec<Entry>,
}

#[cfg(test)]
#[derive(Deserialize)]
struct Entry {
   #[serde(flatten)]
   item:    Listed,
   version: Version,
   sha256:  String,
   crc32:   u32,
   #[serde(rename = "min-sunbird")]
   minimum: Option<String>,
   #[serde(rename = "min-discord")]
   discord: Option<String>,
}

pub struct Release {
   pub item:    Listed,
   pub version: Version,
   pub crc:     u32,
}

#[derive(Default)]
pub struct Releases {
   pub available:   BTreeMap<String, Release>,
   /// Only for the Android catalog, and only if no release explicitly matches.
   pub unconfirmed: BTreeMap<String, Release>,
   // Old site archives can also list registry plugins. An incompatible
   // release must not make the installer fall back to that older copy.
   pub names:       BTreeSet<String>,
}

#[cfg(test)]
fn parse(bytes: &[u8], origin: &str, loader: &str) -> Option<Releases> {
   if bytes.len() > 1 << 20 {
      return None;
   }
   let index: Index = serde_json::from_slice(bytes).ok()?;
   if index.schema != 1 || index.minimum.is_empty() {
      return None;
   }
   let mut releases = Releases::default();
   for Entry {
      mut item,
      version,
      sha256,
      crc32,
      minimum,
      discord,
   } in index.plugins
   {
      let name = item.name.clone();
      if !crate::repos::plugin_name(&name)
         || item.format != Format::Wasm
         || !version.cmp_precedence(&Version::new(0, 0, 0)).is_gt()
         || sha256.len() != 64
         || !sha256.bytes().all(|b| b.is_ascii_hexdigit())
      {
         return None;
      }
      releases.names.insert(name.clone());
      let candidates = if item.platform.supported() {
         &mut releases.available
      } else if item.platform.catalog_candidate() {
         &mut releases.unconfirmed
      } else {
         continue;
      };
      if loader < index.minimum.as_str()
         || minimum.as_deref().is_some_and(|min| loader < min)
         || discord
            .as_deref()
            .is_some_and(crate::update::discord_outdated)
         || candidates
            .get(&name)
            .is_some_and(|old| !version.cmp_precedence(&old.version).is_gt())
      {
         continue;
      }
      item.version = Some(version.to_string());
      item.download = Some(Download {
         url:    format!("{origin}/{name}/{version}/plugin.wasm"),
         sha256: Some(sha256),
      });
      candidates.insert(name, Release {
         item,
         version,
         crc: crc32,
      });
   }
   Some(releases)
}

pub fn fetch() -> Releases {
   // Fork catalogs are served by the site in update::Site; do not call upstream's registry.
   Releases::default()
}

#[cfg(test)]
mod tests {
   use super::*;

   #[test]
   fn selects_compatible_releases_from_plain_json() {
      let data = |version: &str| {
         format!(
            r#"{{"name":"test","description":"test","format":"wasm","version":"{version}","sha256":"{}","crc32":12}}"#,
            "a".repeat(64)
         )
      };
      let valid = format!(
         r#"{{"schema":1,"min-sunbird":"2026.12.06.2239","plugins":[{},{}]}}"#,
         data("1.10.0"),
         data("1.9.0")
      );
      let loader = "2026.12.06.2239-ad03d8db";
      let releases = parse(valid.as_bytes(), ORIGIN, loader).expect("valid index");
      assert_eq!(releases.available["test"].version, Version::new(1, 10, 0));
      assert_eq!(
         releases.available["test"].item.version.as_deref(),
         Some("1.10.0")
      );
      let prerelease = valid.replace("1.9.0", "1.10.0-rc.1");
      let selected = parse(prerelease.as_bytes(), ORIGIN, loader).expect("prerelease");
      assert_eq!(selected.available["test"].version, Version::new(1, 10, 0));
      let rebuild = valid.replace("1.9.0", "1.10.0+build.2");
      let selected = parse(rebuild.as_bytes(), ORIGIN, loader).expect("build metadata");
      assert_eq!(selected.available["test"].version, Version::new(1, 10, 0));
      for old in ["0", "2026.12.06.2238-before"] {
         let blocked = parse(valid.as_bytes(), ORIGIN, old).expect("older loader");
         assert!(blocked.available.is_empty());
         assert!(blocked.names.contains("test"));
      }
      let stricter = valid.replacen(
         r#""version":"1.10.0""#,
         r#""version":"1.10.0","min-sunbird":"2026.12.07.0000""#,
         1,
      );
      let compatible = parse(stricter.as_bytes(), ORIGIN, loader).expect("release history");
      assert_eq!(compatible.available["test"].version, Version::new(1, 9, 0));
      assert!(
         parse(
            valid.replace("1.10.0", "../bad").as_bytes(),
            ORIGIN,
            loader
         )
         .is_none()
      );
      assert!(
         parse(
            valid.replace(&"a".repeat(64), "invalid").as_bytes(),
            ORIGIN,
            loader
         )
         .is_none()
      );
      assert!(parse(br#"{"schema":1,"plugins":[]}"#, ORIGIN, loader).is_none());
   }
}
