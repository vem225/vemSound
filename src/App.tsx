import { useState } from "react";
import { EqualizerView } from "./components/EqualizerView";
import { LibraryView } from "./components/LibraryView";
import { OnlineView } from "./components/OnlineView";
import { PlayerBar } from "./components/PlayerBar";
import { SettingsView } from "./components/SettingsView";
import { Sidebar, type ViewId } from "./components/Sidebar";
import { usePlayer } from "./hooks/usePlayer";
import type { Track } from "./lib/audio";

const TITLES: Record<ViewId, string> = {
  library: "Моя музыка",
  online: "Из интернета",
  equalizer: "Эквалайзер",
  settings: "О плеере",
};

export default function App() {
  const [view, setView] = useState<ViewId>("library");
  const player = usePlayer();

  const handleAddedTrack = (track: Track) => {
    player.addTracks([track], true);
  };

  return (
    <div className="app">
      <Sidebar view={view} onNavigate={setView} />

      <main className="main">
        <header className="topbar">
          <h1>{TITLES[view]}</h1>
          {player.currentTrack && view !== "library" && (
            <span className="topbar-track">{player.currentTrack.title}</span>
          )}
        </header>

        <div className="content">
          {view === "library" && (
            <LibraryView
              tracks={player.tracks}
              currentId={player.currentId}
              isPlaying={player.isPlaying}
              onAddFiles={player.addFiles}
              onAddTracks={player.addTracks}
              onSelectTrack={player.selectTrack}
            />
          )}
          {view === "online" && <OnlineView onTrackAdded={handleAddedTrack} />}
          {view === "equalizer" && (
            <EqualizerView
              gains={player.gains}
              enabled={player.eqEnabled}
              activePresetId={player.activePresetId}
              onToggle={player.setEqEnabled}
              onGain={player.setBandGain}
              onPreset={player.applyPreset}
              onReset={player.resetEq}
            />
          )}
          {view === "settings" && <SettingsView />}
        </div>
      </main>

      <PlayerBar
        track={player.currentTrack}
        isPlaying={player.isPlaying}
        time={player.time}
        duration={player.duration}
        volume={player.volume}
        onTogglePlay={player.togglePlay}
        onNext={player.next}
        onPrev={player.prev}
        onSeek={player.seek}
        onVolume={player.setVolume}
      />
    </div>
  );
}
