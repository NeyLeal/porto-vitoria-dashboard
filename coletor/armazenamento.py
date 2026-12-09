import copy
import json
import os
import re
import tempfile
from dataclasses import dataclass, field
from pathlib import Path

from coletor.tipos import Json

_MES = re.compile(r"^(\d{4})-(\d{2})\.json$")
_ANO = re.compile(r"^(\d{4})\.json$")


class ArmazenamentoInvalido(Exception):
    pass


@dataclass
class Estado:
    agora: Json | None = None
    visitas: dict[str, Json] = field(default_factory=dict)
    bercos: dict[str, Json] = field(default_factory=dict)
    diario: dict[str, Json] = field(default_factory=dict)
    coleta: Json | None = None
    indice: Json | None = None


def serializar(conteudo: Json) -> bytes:
    texto = json.dumps(conteudo, ensure_ascii=False, sort_keys=True, indent=2)
    return f"{texto}\n".encode()


def _ler(caminho: Path) -> Json:
    try:
        conteudo = json.loads(caminho.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as erro:
        raise ArmazenamentoInvalido(f"arquivo ilegível: {caminho.name}") from erro
    if not isinstance(conteudo, dict):
        raise ArmazenamentoInvalido(f"arquivo inválido: {caminho.name}")
    return conteudo


def _ler_opcional(caminho: Path) -> Json | None:
    return _ler(caminho) if caminho.is_file() else None


def _ler_pasta(pasta: Path, padrao: re.Pattern[str]) -> dict[str, Json]:
    if not pasta.is_dir():
        return {}
    return {
        caminho.stem: _ler(caminho)
        for caminho in sorted(pasta.iterdir())
        if padrao.match(caminho.name)
    }


def carregar(raiz: Path) -> Estado:
    return Estado(
        agora=_ler_opcional(raiz / "agora.json"),
        visitas=_ler_pasta(raiz / "visitas", _MES),
        bercos=_ler_pasta(raiz / "bercos", _MES),
        diario=_ler_pasta(raiz / "diario", _ANO),
        coleta=_ler_opcional(raiz / "coleta.json"),
        indice=_ler_opcional(raiz / "indice.json"),
    )


def arquivos_do_estado(estado: Estado) -> dict[str, Json]:
    arquivos: dict[str, Json] = {}
    if estado.agora is not None:
        arquivos["agora.json"] = estado.agora
    if estado.coleta is not None:
        arquivos["coleta.json"] = estado.coleta
    if estado.indice is not None:
        arquivos["indice.json"] = estado.indice
    for mes, conteudo in estado.visitas.items():
        arquivos[f"visitas/{mes}.json"] = conteudo
    for mes, conteudo in estado.bercos.items():
        arquivos[f"bercos/{mes}.json"] = conteudo
    for ano, conteudo in estado.diario.items():
        arquivos[f"diario/{ano}.json"] = conteudo
    return arquivos


def gravar_atomico(caminho: Path, conteudo: bytes) -> None:
    caminho.parent.mkdir(parents=True, exist_ok=True)
    descritor, temporario = tempfile.mkstemp(dir=caminho.parent, prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(descritor, "wb") as arquivo:
            arquivo.write(conteudo)
            arquivo.flush()
            os.fsync(arquivo.fileno())
        os.replace(temporario, caminho)
    except BaseException:
        Path(temporario).unlink(missing_ok=True)
        raise


def gravar_alterados(raiz: Path, arquivos: dict[str, Json]) -> list[str]:
    alterados: list[str] = []
    for relativo, conteudo in sorted(arquivos.items()):
        caminho = raiz / relativo
        novo = serializar(conteudo)
        if caminho.is_file() and caminho.read_bytes() == novo:
            continue
        gravar_atomico(caminho, novo)
        alterados.append(relativo)
    return alterados


def sem_campos_volateis(arquivos: dict[str, Json]) -> dict[str, Json]:
    limpos = copy.deepcopy(arquivos)
    agora = limpos.get("agora.json")
    if agora is not None:
        agora.pop("coletado_em", None)
        agora.pop("verificado_em", None)
        agora.pop("fonte_atualizada_em", None)
    coleta = limpos.get("coleta.json")
    if coleta is not None:
        coleta.pop("ultima_coleta", None)
        for fonte in coleta.get("fontes", {}).values():
            fonte.pop("ultimo_ok", None)
    for relativo, conteudo in limpos.items():
        if relativo.startswith("visitas/"):
            for visita in conteudo["visitas"]:
                visita.pop("visto_ultimo_em", None)
    return limpos
