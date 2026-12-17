fn main() {
    napi_build::setup();
    pkg_config::Config::new()
        .probe("sqlite3")
        .expect("sqlite3 development files must be installed");
    println!("cargo:rustc-link-lib=sqlite3");
}
