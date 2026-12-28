from pathlib import Path

def build_message(shared_greeting: str) -> str:
    return f"pyapp: {shared_greeting.strip()}"
