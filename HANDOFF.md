# Music Shelf — Documento de Continuidade (Handoff)

Use este documento para continuar o desenvolvimento do **Music Shelf** em um novo chat sem perder contexto.

---

## 1. Visão Geral do Projeto
- **Nome provisório:** Music Shelf
- **Diretório:** `c:\Users\Windows\Desktop\cc\projetos\music shelf`
- **Stack atual:** HTML, CSS e JavaScript puros (sem frameworks, sem bundler/build step; scripts clássicos para funcionar tanto abrindo `index.html` diretamente via `file://` quanto via servidor local HTTP).
- **Estilo visual:** Sala analógica Hi-Fi em tons de madeira nogueira/espresso escuro (`#120d0b`–`#281f1a`) com acentos em âmbar/latão (`#e5a147`, `#f6be6d`), tipografia `Fraunces` + `DM Sans` + `JetBrains Mono`.
- **Ambiente do usuário:** Windows, usando **Zen Browser** (baseado em Firefox). Já possui **Node.js** e **Python 3.14** instalados no PC.

---

## 2. Estrutura de Arquivos Atual
- `index.html` — Estrutura completa: cabeçalho com contador de discos, botão de Configurações e Adicionar Disco; barra de filtros; prateleira de vinis; mini-player flutuante; overlay da vitrola com tracklist + visualizador VFD + barra de reprodução; modal de Upload/Edição; modal de Configurações.
- `styles.css` — Design system completo, prateleiras de madeira 3D, efeito de destaque no hover dos vinis, vitrola responsiva (`container-type: inline-size` + braço em `cqw`), visualizador VFD em alumínio escovado/vidro escuro, equalizador de 6 bandas e modal de configurações.
- `app.js` — Controlador principal: renderização responsiva da prateleira, filtros, player `<audio>`, grafo Web Audio API (`MediaElementAudioSourceNode -> 6x BiquadFilterNode -> AnalyserNode -> destination`), visualizador VFD otimizado em `<canvas>`, modal de upload/edição e modal de configurações (dispositivo de saída, equalizador e armazenamento).
- `db.js` — Camada de persistência `IndexedDB` (`MusicShelfDB`, stores `albums` e `meta`) com commits em `tx.oncomplete` e proteção de reconexão.
- `demo-data.js` — Apenas o gerador de capa SVG padrão (`generateDefaultCoverBlob`) caso o usuário envie um disco sem imagem. *(Os discos de exemplo foram removidos a pedido do usuário.)*
- `Prompt inicial.txt` — Prompt original do projeto.
- `backups/` — Backups compactados `.zip` de versões anteriores do projeto.

---

## 3. Funcionalidades Já Implementadas e Validadas
1. **Prateleira de Discos de Vinil**
   - Prateleiras de madeira agrupadas dinamicamente por largura da tela.
   - Ao passar o mouse sobre um disco, ele sobe/escala em destaque, o vinil preto desliza parcialmente para fora da capa e os demais discos recuam suavemente.
   - Inicia vazia (sem discos de exemplo; `loadLibrary()` também limpa automaticamente qualquer registro `demo-*` antigo do `IndexedDB`).
2. **Upload, Edição e Remoção de Discos (`IndexedDB`)**
   - Upload de capa (drag-and-drop ou seletor, com capa SVG automática se omitida) e múltiplos arquivos de áudio (`.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, etc.).
   - Campos: Nome do Álbum, Artista, Ano e Estilo; permite renomear, reordenar e remover faixas; ordenação natural dos arquivos e leitura automática de duração.
   - Edição segura mesmo enquanto o álbum está tocando (rastreia a faixa atual pelo `id`).
3. **Filtros**
   - Busca textual (álbum, artista, ano, estilo ou nome da música) + filtros dinâmicos por **Artista**, **Ano** e **Estilo** (insensíveis a maiúsculas/minúsculas e sincronizados ao editar/remover discos).
4. **Vitrola e Reprodutor**
   - Ao clicar em um disco, expande para a tela da vitrola e inicia a reprodução automaticamente.
   - Vitrola (`SL-1200`, `33⅓ RPM`) com disco girando, capa no rótulo central e braço/agulha proporcional (`cqw`) que se posiciona sobre os sulcos ao tocar e retorna ao apoio ao pausar.
   - Lista de músicas à esquerda: clique simples seleciona; **clique duplo** (via delegação de eventos) pula imediatamente para a faixa.
   - Barra inferior com **Voltar**, **Pausar/Tocar**, **Avançar**, barra de progresso interativa (clique/arraste/teclado), botão do **Visualizador VFD** à esquerda do volume, mudo e slider de volume.
   - Mini-player flutuante ao voltar para a prateleira enquanto a música toca.
5. **Visualizador de Frequências VFD**
   - Ativado pelo botão de espectro à esquerda do ajuste de volume.
   - Visual inspirado em hardware VFD (laterais de alumínio escovado com parafusos, vidro fumê, escala `32Hz`–`16kHz`, matriz 32×16 com gradiente verde → amarelo → laranja + picos suspensos).
   - 3 botões redondos na lateral esquerda da tela VFD alternam entre: **Barras VFD**, **Picos Suspensos** e **Espelho Estéreo**.
   - Otimizado para estabilidade de FPS: fundo/grade pré-renderizados em canvas offscreen, tabela logarítmica de bins pré-calculada, zero alocações e zero reflow por frame, `smoothingTimeConstant = 0.55`.
6. **Modal de Configurações**
   - Acessível por dois botões: no **cabeçalho** (ao lado do contador de discos) e na **barra superior da vitrola** (à esquerda do botão **Editar**).
   - **Aba Reprodução (aberta por padrão):**
     - **Dispositivo de saída:** usa `setSinkId` (no `<audio>` e no `AudioContext`), com suporte a `selectAudioOutput()` (Zen Browser/Firefox) e `enumerateDevices()` (Chrome/Edge), salvando a preferência localmente. *(Requer contexto seguro como `localhost`/HTTPS para trocar saída).*
     - **Equalizador de 6 bandas (estilo Spotify adaptado ao tema Music Shelf):** frequências `60Hz`, `150Hz`, `400Hz`, `1KHz`, `2.4KHz`, `15KHz` (`+12dB` a `-12dB`), interruptor de ativar/desativar, curva suave interativa (arraste, clique na coluna, clique duplo para zerar banda, teclado), predefinições prontas (*Flat*, *Vinil Quente*, *Grave Reforçado*, *Acústico*, *Rock*, *Jazz*, *Eletrônica*, *Vocal*), salvar/excluir predefinições personalizadas e botão **Redefinir**. Conectado em tempo real à Web Audio API antes do VFD.
   - **Aba Armazenamento (abaixo de Reprodução):**
     - Exibe o consumo interno da página (`navigator.storage.estimate()` + cálculo exato dos `Blob`s), barra de uso da cota, tamanho separado de músicas vs. capas, contagem de discos/faixas e lista de **uso por disco**.

---

## 4. Ponto Atual da Conversa e Próximos Passos Possíveis
- Estávamos discutindo como permitir que o usuário escolha **outro disco/pasta do Windows** (ex.: `D:\`) para guardar as músicas sem ficar preso ao `IndexedDB` no `C:\` do navegador.
- Avaliamos duas opções:
  1. **Modo híbrido no navegador** (IndexedDB padrão + servidor local Python com auto-encerramento via heartbeat) — descartado como prioridade caso vire app desktop.
  2. **Converter o Music Shelf em um app desktop independente** (mantendo 100% do HTML, CSS e JS atuais):
     - **Tauri:** `.exe` bem leve (~8–15 MB) e baixo uso de RAM (~40–80 MB); precisa instalar **Rust** no PC apenas para compilar (quem baixar o app depois não precisa de Rust).
     - **Electron:** configuração imediata usando o **Node.js** já instalado; 100% JavaScript, porém `.exe` maior (~100–150 MB) e mais RAM (~150–250 MB).
- **Decisão pendente:** o usuário ainda vai decidir se quer converter para app desktop (**Tauri** ou **Electron**) ou adicionar novas funções na versão web primeiro.

---

## 5. Mensagem Pronta para Iniciar o Novo Chat
> Copie e cole o texto abaixo no novo chat:

```text
Estou continuando o desenvolvimento do projeto "Music Shelf" na pasta `c:\Users\Windows\Desktop\cc\projetos\music shelf`.
Leia o arquivo `HANDOFF.md` dessa pasta para entender tudo o que já foi implementado, a arquitetura atual e onde paramos.
```
