fn main() {
    pkg_config::Config::new()
        .probe("mpv")
        .expect("libmpv development files must be installed");

    println!("cargo:rustc-link-lib=mpv");
}
