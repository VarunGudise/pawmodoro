"""Every setting in one place. Override any of them with an environment variable."""

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./pawmodoro.db"

    # "claude" asks the AI. "keyword" is a free word-matching stand-in for local demos and tests.
    checker: str = "claude"
    # Named AI_ and not CLAUDE_, because Claude Code sets its own CLAUDE_ variables.
    ai_model: str = "claude-opus-5-6"
    ai_effort: str = "low"
    ai_timeout_seconds: float = 8.0

    # Limits that keep the AI bill and abuse under control.
    checks_per_minute: int = 20
    checks_per_day: int = 400
    ai_calls_per_day_total: int = 2000
    new_devices_per_hour_per_ip: int = 20

    room_max_members: int = 8
    room_lifetime_seconds: int = 4 * 60 * 60

    @property
    def sqlalchemy_url(self) -> str:
        """Hosts hand out postgres:// URLs, but SQLAlchemy needs the driver named."""
        for prefix in ("postgres://", "postgresql://"):
            if self.database_url.startswith(prefix):
                return "postgresql+psycopg://" + self.database_url[len(prefix) :]
        return self.database_url


settings = Settings()
