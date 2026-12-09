import re
from datetime import UTC, datetime, timedelta, timezone

FUSO = timezone(timedelta(hours=-3))

_DATA_BR = re.compile(r"(\d{2})/(\d{2})/(\d{4})\D{0,12}?(\d{2}):(\d{2})(?::(\d{2}))?")
_DATA_ISO = re.compile(r"(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?")


def agora() -> datetime:
    return datetime.now(UTC).astimezone(FUSO).replace(microsecond=0)


def para_iso(momento: datetime) -> str:
    return momento.astimezone(FUSO).replace(microsecond=0).isoformat()


def de_iso(texto: str) -> datetime:
    return datetime.fromisoformat(texto).astimezone(FUSO)


def _montar(partes: tuple[str | None, ...]) -> str | None:
    ano, mes, dia, hora, minuto, segundo = partes
    if None in (ano, mes, dia, hora, minuto):
        return None
    try:
        momento = datetime(
            int(str(ano)),
            int(str(mes)),
            int(str(dia)),
            int(str(hora)),
            int(str(minuto)),
            int(segundo or 0),
            tzinfo=FUSO,
        )
    except ValueError:
        return None
    return para_iso(momento)


def data_br_para_iso(texto: str | None) -> str | None:
    if not texto:
        return None
    encontrado = _DATA_BR.search(texto)
    if encontrado is None:
        return None
    dia, mes, ano, hora, minuto, segundo = encontrado.groups()
    return _montar((ano, mes, dia, hora, minuto, segundo))


def data_servidor_para_iso(texto: str | None) -> str | None:
    if not texto:
        return None
    encontrado = _DATA_ISO.search(texto)
    if encontrado is None:
        return None
    return _montar(encontrado.groups())


def hora_cheia(momento: datetime) -> datetime:
    return momento.replace(minute=0, second=0, microsecond=0)


def datas_br_para_iso(texto: str) -> list[str]:
    resultado: list[str] = []
    for encontrado in _DATA_BR.finditer(texto):
        dia, mes, ano, hora, minuto, segundo = encontrado.groups()
        convertido = _montar((ano, mes, dia, hora, minuto, segundo))
        if convertido is not None:
            resultado.append(convertido)
    return resultado
