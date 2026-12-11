from typing import Any

Json = dict[str, Any]


class FonteIndisponivel(Exception):
    pass


class LayoutMudou(Exception):
    pass
