import React from 'react';
import { Compass, Play, Square, Sparkles } from 'lucide-react';
import type { GenreId, RhythmPattern } from '../types/rhythm';
import { GENRE_BY_ID, GENRE_DEFINITIONS } from '../math/genreClusters';

interface GenreClusterPanelProps {
  patterns: RhythmPattern[];
  selectedGenre: GenreId | null;
  autoPlayGenre: boolean;
  onSelectGenre: (genreId: GenreId | null) => void;
  onToggleAutoPlay: () => void;
  onAssignGenreToZone: (zoneIndex: number, genreId: GenreId) => void;
  onApplyRecommendedBpm: (bpm: number) => void;
}

export const GenreClusterPanel: React.FC<GenreClusterPanelProps> = ({
  patterns,
  selectedGenre,
  autoPlayGenre,
  onSelectGenre,
  onToggleAutoPlay,
  onAssignGenreToZone,
  onApplyRecommendedBpm,
}) => {
  const counts = React.useMemo(() => {
    const map = new Map<GenreId, number>();
    for (const g of GENRE_DEFINITIONS) map.set(g.id, 0);
    for (const p of patterns) {
      for (const gid of p.genres) {
        map.set(gid, (map.get(gid) ?? 0) + 1);
      }
    }
    return map;
  }, [patterns]);

  const activeDef = selectedGenre ? GENRE_BY_ID[selectedGenre] : null;

  return (
    <div className="genre-panel">
      <div className="genre-panel-header">
        <div className="section-title-group">
          <Compass size={15} className="text-cyan" />
          <h3>12ジャンル集合クラスタ</h3>
          {selectedGenre && (
            <button className="btn-xs" onClick={() => onSelectGenre(null)}>
              全表示に戻す
            </button>
          )}
        </div>

        {activeDef && (
          <div className="genre-action-bar">
            <button
              className={`btn-autoplay ${autoPlayGenre ? 'is-running' : ''}`}
              onClick={onToggleAutoPlay}
              title="選択中ジャンル集合のパターンを自動巡回試聴"
            >
              {autoPlayGenre ? <Square size={12} /> : <Play size={12} />}
              集合内 Auto-Play
            </button>
            <button
              className="btn-xs"
              onClick={() => onApplyRecommendedBpm(activeDef.recommendedBpm)}
              title={`推奨BPM (${activeDef.recommendedBpm}) を適用`}
            >
              <Sparkles size={11} /> {activeDef.recommendedBpm} BPM
            </button>
            <button
              className="btn-xs"
              onClick={() => onAssignGenreToZone(0, activeDef.id)}
            >
              → Zone A
            </button>
            <button
              className="btn-xs"
              onClick={() => onAssignGenreToZone(1, activeDef.id)}
            >
              → Zone B
            </button>
          </div>
        )}
      </div>

      <div className="genre-grid">
        {GENRE_DEFINITIONS.map((g) => {
          const count = counts.get(g.id) ?? 0;
          const isSelected = selectedGenre === g.id;
          return (
            <button
              key={g.id}
              className={`genre-chip ${isSelected ? 'is-selected' : ''} ${count === 0 ? 'is-empty' : ''}`}
              style={
                {
                  '--genre-color': g.color,
                } as React.CSSProperties
              }
              onClick={() => onSelectGenre(isSelected ? null : g.id)}
              title={`${g.nameJa}: ${g.description} (推奨 ${g.recommendedBpm} BPM)`}
            >
              <span className="genre-dot" style={{ backgroundColor: g.color }} />
              <span className="genre-name">{g.nameJa}</span>
              <span className="genre-count mono">{count}</span>
            </button>
          );
        })}
      </div>

      {activeDef && (
        <div className="genre-desc-bar">
          <span className="genre-dot" style={{ backgroundColor: activeDef.color }} />
          <strong>{activeDef.nameJa}</strong>
          <span className="muted">— {activeDef.description}</span>
        </div>
      )}
    </div>
  );
};
