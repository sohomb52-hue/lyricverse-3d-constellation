# ✦ LYRICVERSE
### Every Word Has a Star. Every Song Has a Universe.

<p align="center">
  <img src="https://readme-typing-svg.demolab.com?font=Orbitron&weight=600&size=22&pause=1000&color=75C9FF&center=true&vCenter=true&width=650&lines=Music+Beyond+What+You+Hear.;Words+Turn+Into+Stars.;Songs+Become+Constellations." alt="LYRICVERSE animated introduction" />
</p>

<p align="center">
  <b>An immersive, cosmic music visualization experience.</b>
  <br/>
  Turning individual lyric words into glowing stars, connected sequentially to create a living constellation synchronized with music.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Project-LYRICVERSE-172554?style=for-the-badge&logo=github&logoColor=white" />
  <img src="https://img.shields.io/badge/Experience-Interactive-312E81?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Focus-Music%20Visualization-075985?style=for-the-badge" />
  <img src="https://img.shields.io/badge/Status-In%20Development-854D0E?style=for-the-badge" />
</p>

---

## 🌌 The Idea

What if you could actually *see* a song being written across the universe?

Most music players display lyrics as ordinary text. LYRICVERSE explores a different approach.

Instead of displaying lyrics in a conventional box, every individual word becomes a glowing star floating in a cosmic environment.

As the song progresses:

- A new star appears for every lyric word.
- The corresponding word is revealed beside its star.
- A luminous connection travels from the previous star to the new one.
- Completed stars and connections remain visible.
- The entire song gradually forms a unique constellation.

**The stars are the words. The connections are the sequence. The constellation is the song.**

---

## ✨ Core Features

### ⭐ Word-to-Star Visualization
Every lyric word is represented by an individual celestial object.

- Individual star generation.
- Animated star appearance.
- Glowing word labels.
- Dynamic positioning.
- Persistent completed stars.

### 🔗 Sequential Constellation Connections
Words are connected in the exact chronological order of the lyrics.

- Animated connecting lines.
- Travelling light particles.
- Sequential connection logic.
- Growing constellation structures.
- Active-word highlighting.

### 🎵 Audio Synchronization
The visual experience follows the actual audio playback timeline.

- Play and pause synchronization.
- Resume support.
- Forward and backward seeking.
- Word-level timestamps.
- Timeline reconstruction.

### 🪐 Cosmic Environment
An interactive universe designed around the progression of music.

- Deep-space backgrounds.
- Nebula-inspired environments.
- Glowing particles.
- Shooting stars.
- Aurora effects.
- Cinematic camera movement.

### 🌠 Constellation Modes
Different ways to visually represent the same song.

| Mode | Experience |
|---|---|
| Organic | Naturally expanding star formation |
| Spiral | Words arranged along a galaxy spiral |
| Wave | Flowing wave-like constellation |
| Galaxy | Expanding cosmic structure |

### 🎼 Internal Lyric Timing
LYRICVERSE is designed to work without depending on LRC files.

Its intended timing workflow supports:

- User-provided lyrics.
- Audio upload.
- Internal word-alignment processing.
- Manual timestamp editing.
- Pre-timed original demo tracks.

Automatic word alignment requires a compatible alignment model; manual timing remains available as a fallback.

---

## 🧠 How It Works

```mermaid
flowchart TD
    A["Audio Input"] --> B["Lyric Input"]
    B --> C["Internal Lyric Timing Engine"]
    A --> C
    C --> D["Word-Level Timestamp Data"]
    D --> E["WordStar Engine"]
    E --> F["Constellation Layout Engine"]
    F --> G["Sequential Connection Renderer"]
    G --> H["Cosmic Visual Experience"]
    I["Audio Playback Clock"] --> E
    I --> G
```

The application is designed around a simple principle:

**Visual events must follow the audio timeline, not an independent animation timer.**

This makes it possible to reconstruct the constellation when a listener pauses, resumes or seeks through a song.

---

## 🛠️ Technology Stack

The architecture is intended to use the following technologies. Actual implementation may vary as development progresses.

| Technology | Purpose |
|---|---|
| React | User interface |
| JavaScript / TypeScript | Application logic |
| Three.js | 3D cosmic environment |
| React Three Fiber | React-based 3D rendering |
| Web Audio API | Audio processing and playback |
| HTML Audio API | Playback timeline |
| Canvas / Shaders | Particle and visual effects |
| CSS | Responsive interface and visual styling |

---

## 🏗️ Project Architecture

```text
LYRICVERSE/
│
├── public/
│   ├── assets/
│   └── demo/
│
├── src/
│   ├── components/
│   │   ├── MusicPlayer/
│   │   ├── PlayerControls/
│   │   ├── CosmicInterface/
│   │   └── LyricConstellationVisualizer/
│   │
│   ├── engines/
│   │   ├── WordStarEngine/
│   │   ├── InternalLyricAlignmentEngine/
│   │   ├── ConstellationConnectionEngine/
│   │   ├── ConstellationLayoutEngine/
│   │   ├── CameraChoreography/
│   │   └── AudioSynchronizer/
│   │
│   ├── visualizers/
│   │   ├── Organic/
│   │   ├── Spiral/
│   │   ├── Wave/
│   │   └── Galaxy/
│   │
│   ├── hooks/
│   ├── utils/
│   ├── shaders/
│   └── data/
│
├── package.json
└── README.md
```

*Illustrative architecture; the actual repository structure may differ.*

---

## 🎨 Visual Direction

LYRICVERSE follows a cinematic cosmic aesthetic.

| Element | Visual Direction |
|---|---|
| Background | Deep navy and black |
| Stars | White and icy blue |
| Connections | Luminous blue-white |
| Nebulae | Blue and violet |
| Particles | Soft glowing cosmic dust |
| Camera | Cinematic and fluid |
| Interface | Minimal and immersive |

The objective is to make the universe itself the interface rather than placing a conventional music dashboard over a space background.

---

## 🚀 Getting Started

### Prerequisites

- Node.js
- pnpm
- A modern browser with audio playback and WebGL support.

### Installation

```bash
git clone https://github.com/sohomb52-hue/LYRICVERSE.git

cd LYRICVERSE

pnpm install

pnpm dev
```

### Production Build

```bash
pnpm build
```

### Preview Production Build

```bash
pnpm preview
```

Use the package scripts defined in the actual project if their names differ.

---

## 🧪 Development Roadmap

- [x] Core project concept and visual direction
- [x] Word-to-star interaction design
- [ ] Functional word-level constellation renderer
- [ ] Sequential star connection engine
- [ ] Audio playback synchronization
- [ ] Internal lyric timing engine
- [ ] Manual word-timestamp editor
- [ ] Original synchronized demo experience
- [ ] Organic constellation mode
- [ ] Spiral constellation mode
- [ ] Wave constellation mode
- [ ] Galaxy expansion mode
- [ ] Cinematic camera choreography
- [ ] Mobile and tablet optimization
- [ ] Performance optimization
- [ ] Deployment testing

*The checklist should be updated as features are implemented and verified.*

---

## 📸 Screenshots & Demonstrations

Screenshots and GIF demonstrations will be added here as the visualizer develops.

Suggested captures:

| Preview | Description |
|---|---|
| Landing Page | The LYRICVERSE introduction |
| First Star | The first lyric word appearing |
| Sequential Connection | Two stars connected by light |
| Growing Constellation | Multiple words forming a structure |
| Galaxy Mode | The completed cosmic visualization |

To add a screenshot:

```markdown
![LYRICVERSE Preview](screenshots/preview.png)
```

To add an animation:

```markdown
![Constellation Animation](screenshots/constellation-demo.gif)
```

---

## 💡 What Makes LYRICVERSE Different?

LYRICVERSE is built around a different way of experiencing music.

Instead of treating lyrics as text that accompanies audio, it treats every word as a visual event.

The listener doesn't simply read the song.

They watch it take shape.

A song becomes a sequence of lights, connections and movement, eventually forming a visual universe unique to its lyrics and timing.

---

## 🔮 Future Possibilities

- More advanced audio-reactive environments.
- Dynamic constellation shapes based on musical intensity.
- Beat-aware particle effects.
- Emotion-inspired visual transitions.
- Customizable cosmic environments.
- Saved constellation artwork.
- Shared visual music experiences.

---

## 👨‍💻 Creator

**Sohom Banerjee**

Cybersecurity student | Developer | Creative Technology Enthusiast

GitHub: [@sohomb52-hue](https://github.com/sohomb52-hue)

Instagram: [@spideyinthehouse_x](https://www.instagram.com/spideyinthehouse_x/)

---

## 📜 License

Choose and add an appropriate open-source license before distributing the project.

---

<p align="center">
  <b>LYRICVERSE</b>
  <br/>
  <i>Some songs deserve more than subtitles. They deserve a universe.</i>
</p>

<p align="center">
  ✦ Made with curiosity, creativity and a little cosmic imagination. ✦
</p>
