import React from 'react';
import { Compass, Play, Square, Sparkles, Navigation } from 'lucide-react';
import type { GenreId, RhythmPattern } from '../types/rhythm';
import { GENRE_BY_ID, GENRE_DEFINITIONS, getAdjacentGenres } from '../math/genreClusters';

interface GenreClusterPanelProps {
  patterns: RhythmPattern[];
  maxN: number;
  selectedGenre: GenreId | null;
  autoPlayGenre: boolean;
  onSelectGenre: (genreId: GenreId | null) => void;
  onAutoUpgradeN: (neededN: number) => void;
  onToggleAutoPlay: () => void;
  onStartAdjacentAutoChain: (genreId: GenreId) => void;
  onAssignGenreToZone: (zoneIndex: number, genreId: GenreId) => void;
  onApplyRecommendedBpm: (bpm: number) => void;
}

export const GenreClusterPanel: React.FC<GenreClusterPanelProps> = ({
  patterns,
  maxN,
  selectedGenre,
  autoPlayGenre,
  onSelectGenre,
  onAutoUpgradeN,
  onToggleAutoPlay,
  onStartAdjacentAutoChain,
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
  const neighbors = selectedGenre ? getAdjacentGenres(selectedGenre, 3) : [];

  return (
    <div className="genre-panel">
      <div className="genre-panel-header">
        <div className="section-title-group">
          <Compass size={15} className="text-cyan" />
          <h3>12ジャンル集合クラスタ</h3>
          {selectedGenre && (
            <button className="btn-xs" onClick={() => onSelectGenre(null)}>
              全表示
            </button>
          )}
        </div>

        {activeDef && (
          <div className="genre-action-bar">
            <button
              className="btn-auto-tour-sm"
              onClick={() => onStartAdjacentAutoChain(activeDef.id)}
              title="この集合と隣接する集合を大テーブルに自動組立てして遊泳再生"
            >
              <Navigation size={11} /> 隣接オート再生
            </button>
            <button
              className={`btn-autoplay ${autoPlayGenre ? 'is-running' : ''}`}
              onClick={onToggleAutoPlay}
              title="選択中ジャンル集合のパターンを自動巡回試聴"
            >
              {autoPlayGenre ? <Square size={11} /> : <Play size={11} />}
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
              →A
            </button>
            <button
              className="btn-xs"
              onClick={() => onAssignGenreToZone(1, activeDef.id)}
            >
              →B
            </button>
          </div>
        )}
      </div>

      <div className="genre-grid">
        {GENRE_DEFINITIONS.map((g) => {
          const count = counts.get(g.id) ?? 0;
          const isSelected = selectedGenre === g.id;
          const needsHigherN =
            count === 0 &&
            maxN < 5 &&
            (g.id === 'indian' || g.id === 'rite-of-spring');

          return (
            <button
              key={g.id}
              className={`genre-chip ${isSelected ? 'is-selected' : ''} ${count === 0 ? 'is-empty' : ''}`}
              style={{ '--genre-color': g.color } as React.CSSProperties}
              onClick={() => {
                if (needsHigherN) {
                  onAutoUpgradeN(g.id === 'indian' ? 7 : 5);
                  onSelectGenre(g.id);
                } else {
                  onSelectGenre(isSelected ? null : g.id);
                }
              }}
              title={
                needsHigherN
                  ? `${g.nameJa}: クリックすると Max N を自動拡張して表示します`
                  : `${g.nameJa}: ${g.description} (推奨 ${g.recommendedBpm} BPM)`
              }
            >
              <span className="genre-dot" style={{ backgroundColor: g.color }} />
              <span className="genre-name">{g.nameJa}</span>
              <span className="genre-count mono">
                {needsHigherN ? 'N≥5' : count}
              </span>
            </button>
          );
        })}
      </div>

      {activeDef && (
        <div className="genre-desc-bar">
          <span className="genre-dot" style={{ backgroundColor: activeDef.color }} />
          <strong>{activeDef.nameJa}</strong>
          <span className="muted">— {activeDef.description}</span>
          {neighbors.length > 0 && (
            <span className="mono adjacent-inline-list">
              隣接: {neighbors.map((n) => n.shortLabel).join(' / ')}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
