import base64
from email import policy
from email.parser import BytesParser
from unittest.mock import patch

import httpx
import pytest

from app.core.config import settings
from app.services.email_service import (
    GmailApiEmailSender,
    EmailDeliveryError,
)


@pytest.fixture(autouse=True)
def gmail_credentials(monkeypatch):
    monkeypatch.setattr(settings, "GMAIL_CLIENT_ID", "test-id")
    monkeypatch.setattr(settings, "GMAIL_CLIENT_SECRET", "test-secret")
    monkeypatch.setattr(settings, "GMAIL_REFRESH_TOKEN", "test-refresh")
    monkeypatch.setattr(settings, "EMAIL_FROM", "sender@example.com")
    monkeypatch.setattr(
        settings,
        "EMAIL_VERIFICATION_URL",
        "https://example.com/verify-email",
    )
    monkeypatch.setattr(
        settings,
        "PASSWORD_RESET_URL",
        "https://example.com/reset-password",
    )


def test_gmail_verification_delivery():
    with patch("app.services.email_service.httpx.Client") as factory:
        client = factory.return_value.__enter__.return_value
        client.post.side_effect = [
            httpx.Response(200, json={"access_token": "test-access"}),
            httpx.Response(200, json={"id": "message-id"}),
        ]

        GmailApiEmailSender().send_verification_email(
            "student@dau.ac.in", "Student", "test-token"
        )

        assert client.post.call_count == 2
        request = client.post.call_args_list[1].kwargs
        assert request["headers"]["Authorization"] == "Bearer test-access"

        raw = base64.urlsafe_b64decode(request["json"]["raw"])
        message = BytesParser(policy=policy.default).parsebytes(raw)
        assert message["To"] == "student@dau.ac.in"
        assert "test-token" in message.get_body(
            preferencelist=("plain",)
        ).get_content()


def test_missing_credentials(monkeypatch):
    monkeypatch.setattr(settings, "GMAIL_REFRESH_TOKEN", None)

    with pytest.raises(EmailDeliveryError):
        GmailApiEmailSender().send_verification_email(
            "student@dau.ac.in", "Student", "token"
        )


@pytest.mark.parametrize("responses", [
    [httpx.Response(400)],
    [httpx.Response(200, json={})],
    [
        httpx.Response(200, json={"access_token": "test-access"}),
        httpx.Response(403),
    ],
])
def test_gmail_api_failure(responses):
    with patch("app.services.email_service.httpx.Client") as factory:
        client = factory.return_value.__enter__.return_value
        client.post.side_effect = responses

        with pytest.raises(EmailDeliveryError):
            GmailApiEmailSender().send_verification_email(
                "student@dau.ac.in", "Student", "token"
            )


def test_gmail_network_failure():
    with patch("app.services.email_service.httpx.Client") as factory:
        client = factory.return_value.__enter__.return_value
        client.post.side_effect = httpx.ConnectError("Network unavailable")

        with pytest.raises(EmailDeliveryError):
            GmailApiEmailSender().send_verification_email(
                "student@dau.ac.in", "Student", "token"
            )


def test_gmail_password_reset_delivery():
    with patch("app.services.email_service.httpx.Client") as factory:
        client = factory.return_value.__enter__.return_value
        client.post.side_effect = [
            httpx.Response(200, json={"access_token": "test-access"}),
            httpx.Response(200, json={"id": "message-id"}),
        ]

        GmailApiEmailSender().send_password_reset_email(
            "student@dau.ac.in", "Student", "test-reset-token"
        )

        assert client.post.call_count == 2
        request = client.post.call_args_list[1].kwargs
        assert request["headers"]["Authorization"] == "Bearer test-access"

        raw = base64.urlsafe_b64decode(request["json"]["raw"])
        message = BytesParser(policy=policy.default).parsebytes(raw)
        assert message["To"] == "student@dau.ac.in"
        assert "Reset your CCMS password" in message["Subject"]
        assert "test-reset-token" in message.get_body(
            preferencelist=("plain",)
        ).get_content()


def test_gmail_password_reset_failure():
    with patch("app.services.email_service.httpx.Client") as factory:
        client = factory.return_value.__enter__.return_value
        client.post.side_effect = [httpx.Response(500)]

        with pytest.raises(EmailDeliveryError):
            GmailApiEmailSender().send_password_reset_email(
                "student@dau.ac.in", "Student", "token"
            )
