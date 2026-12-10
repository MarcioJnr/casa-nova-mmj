"""
Atualiza o ?v=... dos CSS e JS locais em todos os .html com um hash do conteúdo,
para o navegador buscar a versão nova logo após cada publicação.
Uso: python ferramentas/versionar.py   (rodar antes do commit)
"""
import hashlib
import pathlib
import re

RAIZ = pathlib.Path(__file__).resolve().parent.parent
TAMANHO_HASH = 8
PADRAO = re.compile(r'((?:src|href)=")((?:css|js)/[^"?]+\.(?:css|js))(?:\?v=[0-9a-f]+)?(")')


def hash_do_arquivo(relativo):
    caminho = RAIZ / relativo
    return hashlib.sha256(caminho.read_bytes()).hexdigest()[:TAMANHO_HASH] if caminho.exists() else None


def versionar(html):
    texto = html.read_bytes().decode('utf-8')

    def trocar(m):
        h = hash_do_arquivo(m.group(2))
        return m.group(0) if h is None else m.group(1) + m.group(2) + '?v=' + h + m.group(3)

    novo = PADRAO.sub(trocar, texto)
    if novo != texto:
        html.write_bytes(novo.encode('utf-8'))
        print('atualizado:', html.name)


for arquivo in sorted(RAIZ.glob('*.html')):
    versionar(arquivo)
