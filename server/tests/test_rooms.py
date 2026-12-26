import pytest
from starlette.websockets import WebSocketDisconnect

from app.config import settings
from app.rooms import RoomManager


@pytest.fixture
def code(client, auth):
    return client.post("/v1/rooms", headers=auth).json()["code"]


def hello(token, name, status="focusing"):
    return {"token": token, "name": name, "level": 1, "status": status}


def statuses(message):
    return {member["name"]: member["status"] for member in message["members"]}


def test_friends_see_each_other_and_earn_the_bonus(client, code, new_token):
    url = f"/v1/rooms/{code}/ws"
    with client.websocket_connect(url) as ana, client.websocket_connect(url) as ben:
        ana.send_json(hello(new_token(), "Ana"))
        assert statuses(ana.receive_json()) == {"Ana": "focusing"}
        ben.send_json(hello(new_token(), "Ben"))
        assert statuses(ana.receive_json()) == {"Ana": "focusing", "Ben": "focusing"}
        ben.receive_json()

        ana.send_json({"status": "finished"})
        assert ana.receive_json()["bonus"] is False
        ben.receive_json()
        ben.send_json({"status": "finished"})
        assert ana.receive_json()["bonus"] is True
        assert ben.receive_json()["bonus"] is True


def test_quitting_means_no_bonus(client, code, new_token):
    url = f"/v1/rooms/{code}/ws"
    with client.websocket_connect(url) as ana, client.websocket_connect(url) as ben:
        ana.send_json(hello(new_token(), "Ana", "finished"))
        ana.receive_json()
        ben.send_json(hello(new_token(), "Ben", "quit"))
        assert ana.receive_json()["bonus"] is False


def test_messages_never_contain_tokens(client, code, new_token):
    token = new_token()
    with client.websocket_connect(f"/v1/rooms/{code}/ws") as ana:
        ana.send_json(hello(token, "Ana"))
        assert token not in str(ana.receive_json())


def test_leaving_shows_as_offline(client, code, new_token):
    url = f"/v1/rooms/{code}/ws"
    with client.websocket_connect(url) as ana:
        ana.send_json(hello(new_token(), "Ana"))
        ana.receive_json()
        with client.websocket_connect(url) as ben:
            ben.send_json(hello(new_token(), "Ben"))
            ana.receive_json()
            ben.close()
            assert [m["online"] for m in ana.receive_json()["members"]] == [True, False]


@pytest.mark.parametrize(
    ("first_message", "close_code"),
    [(hello("wrong", "Eve"), 4401), ({"hi": 1}, 4400), ([], 4400)],
)
def test_bad_first_message_is_refused(client, code, first_message, close_code):
    with client.websocket_connect(f"/v1/rooms/{code}/ws") as socket:
        socket.send_json(first_message)
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == close_code


def test_unknown_and_full_rooms_are_refused(client, code, new_token, monkeypatch):
    with client.websocket_connect("/v1/rooms/NOPE22/ws") as socket:
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == 4404

    monkeypatch.setattr(settings, "room_max_members", 0)
    with client.websocket_connect(f"/v1/rooms/{code}/ws") as socket:
        socket.send_json(hello(new_token(), "Ana"))
        with pytest.raises(WebSocketDisconnect) as closed:
            socket.receive_json()
    assert closed.value.code == 4403


def test_rooms_expire():
    now = [0.0]
    manager = RoomManager(clock=lambda: now[0])
    room = manager.create()
    assert manager.get(room.code.lower()) is room
    now[0] = settings.room_lifetime_seconds + 1
    assert manager.get(room.code) is None
