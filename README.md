# Music Shelf

**Music Shelf** é um reprodutor de músicas local com estética analógica Hi-Fi de prateleira de discos de vinil e vitrola (`SL-1200`, `33⅓ RPM`), disponível em **versão web** (HTML/CSS/JS puros) e **versão desktop para Windows** (Tauri v2).

---

## Recursos

- **Prateleira 3D de Vinis:** organização dinâmica por largura da tela, destaque interativo ao passar o mouse e filtros por busca textual, artista, ano e estilo.
- **Organização Personalizada na Prateleira:** segure o botão esquerdo sobre um disco por **1,5s** para destacá-lo e arrastar para qualquer posição ou prateleira — a ordem fica salva automaticamente.
- **Menu de Botão Direito nos Discos:** clique com o botão direito em qualquer disco da prateleira para abrir na vitrola, **editar direto** ou remover sem precisar abrir o álbum.
- **Vitrola & Reprodutor:** disco girando com a capa do álbum no rótulo central, braço animado, lista de faixas com clique duplo, **duração total do álbum**, mini-player flutuante e **Gapless Playback** (reprodução sem pausas entre faixas via duplo deck de áudio).
- **Capa Ampliada:** clique na capa do álbum dentro da vitrola para visualizá-la em tela grande.
- **Propriedades da Faixa (Desktop):** clique com o botão direito em qualquer faixa de um álbum para ver tipo de arquivo, tamanho, data de adição, taxa de bits (`kbps`), taxa de amostragem (`kHz`/`Hz`), canais (*Mono*/*Estéreo*) e local salvo com botão **Mostrar no Explorer**.
- **Visualizador de Frequências VFD:** matriz 32×16 inspirada em hardware VFD em `<canvas>` otimizado, com 3 modos (*Barras VFD*, *Picos Suspensos* e *Espelho Estéreo*).
- **Equalizador de 6 Bandas:** frequências `60Hz`, `150Hz`, `400Hz`, `1KHz`, `2.4KHz` e `15KHz` (`-12dB` a `+12dB`), predefinições prontas e personalizadas em tempo real via Web Audio API.
- **Reprodução Automática Configurável:** interruptor em *Configurações → Reprodução* para ativar ou desativar o play automático ao clicar em um álbum.
- **Dispositivo de Saída:** seleção de saída de áudio diretamente nas Configurações.
- **Integração com o Windows (Desktop):**
  - **Controles de Mídia do Windows (SMTC):** exibe nome da faixa, artista, álbum e capa no painel de controle de mídia do Windows 11, com suporte a teclas de mídia do teclado.
  - **Botões na Miniatura da Barra de Tarefas:** controles *Anterior*, *Play/Pause* e *Próxima* direto na prévia da janela.
  - **Prevenção de Suspensão:** impede que o computador entre em suspensão enquanto uma música estiver tocando.
- **Armazenamento Flexível:**
  - **Versão Desktop (Tauri):** escolha qualquer pasta ou disco do Windows (ex.: `D:\MusicShelf`) para salvar capas, faixas e metadados diretamente no sistema de arquivos.
  - **Versão Web:** armazenamento local via `IndexedDB` no navegador.
- **Formatos Suportados:** MP3, FLAC, WAV, OGG, M4A/AAC, Opus e WebM *(arquivos `.wma` devem ser convertidos antes de importar)*.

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
    └── src-tauri/      # Backend Rust + integração nativa Windows + Tauri v2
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
- `desktop/src-tauri/target/release/music-shelf.exe` (executável portátil)
- `desktop/src-tauri/target/release/bundle/nsis/` (instalador `.exe`)
- `desktop/src-tauri/target/release/bundle/msi/` (instalador `.msi`)
