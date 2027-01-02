fn main() {
    // Says that we know today's Windows. Without it, Windows doesn't let edge.rs put its window over the top bar.
    let windows = tauri_build::WindowsAttributes::new().app_manifest(include_str!("app.manifest"));
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows))
        .expect("Couldn't build it");
}
