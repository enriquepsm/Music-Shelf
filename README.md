# Music Shelf

**Music Shelf** é um reprodutor de músicas local com estética analógica Hi-Fi de prateleira de discos de vinil e vitrola (`SL-1200`, `33⅓ RPM`), disponível em **versão web** (HTML/CSS/JS puros) e **versão desktop para Windows** (Tauri v2).

---

## Recursos

- **Prateleira 3D de Vinis:** organização dinâmica por largura da tela, destaque interativo ao passar o mouse e filtros por busca textual, artista, ano e estilo.
- **Vitrola & Reprodutor:** disco girando com a capa do álbum no rótulo central, braço animado, lista de faixas com clique duplo, mini-player flutuante e **Gapless Playback** (reprodução sem pausas entre faixas).
- **Visualizador de Frequências VFD:** matriz 32×16 inspirada em hardware VFD em `<canvas>` otimizado, com 3 modos (*Barras VFD*, *Picos Suspensos* e *Espelho Estéreo*).
- **Equalizador de 6 Bandas:** frequências `60Hz`, `150Hz`, `400Hz`, `1KHz`, `2.4KHz` e `15KHz` (`-12dB` a `+12dB`), predefinições prontas e personalizadas em tempo real via Web Audio API.
- **Dispositivo de Saída:** seleção de saída de áudio diretamente nas Configurações.
- **Armazenamento Flexível:**
  - **Versão Desktop (Tauri):** escolha qualquer pasta ou disco do Windows (ex.: `D:\MusicShelf`) para salvar capas, faixas e metadados diretamente no sistema de arquivos.
  - **Versão Web:** armazenamento local via `IndexedDB` no navegador.

---

## Estrutura do Projeto

```text
music shelf/
├── index.html          # Versão Web (abra direto no navegador)
├── styles.css
├── app.js
├── db.js
├── demo-data.js
└── desktop/            # Versão Desktop independente (Tauri v2)
    ├── package.json
    ├── src/            # Frontend da versão desktop
    └── src-tauri/      # Backend Rust + configurações do Tauri v2
```

---

## Como Usar

### Versão Web
Basta abrir o arquivo `index.html` diretamente no navegador (ou servir a pasta raiz com qualquer servidor HTTP local).

### Versão Desktop (Tauri v2 — Windows)

**Pré-requisitos para compilar:**
- [Node.js](https://nodejs.org/)
- [Rust (rustup)](https://rustup.rs/)
- [Visual Studio C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/)

**Instalar dependências e compilar:**
```bash
cd desktop
npm install
npm run build
```

Os executáveis e instaladores serão gerados em:
- `desktop/src-tauri/target/release/music-shelf.exe`
- `desktop/src-tauri/target/release/bundle/nsis/` (instalador `.exe`)
- `desktop/src-tauri/target/release/bundle/msi/` (instalador `.msi`)
