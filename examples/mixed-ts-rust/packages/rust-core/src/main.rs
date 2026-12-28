fn greeting() -> &'static str {
    "hello from rust-core"
}

fn main() {
    println!("{}", greeting());
}

#[cfg(test)]
mod tests {
    #[test]
    fn greets() {
        assert_eq!(super::greeting(), "hello from rust-core");
    }
}
