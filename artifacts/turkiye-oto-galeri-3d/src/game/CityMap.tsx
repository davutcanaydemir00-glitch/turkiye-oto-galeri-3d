import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CITY_MAP_PLACES,
  CITY_MAP_NEARBY_EXTENT,
  getCityMapStreetCoordinates,
  clampCityMapCoordinate,
  projectCityMapPoint,
} from './cityMapData';
import type { CityMapPlace, CityMapView } from './cityMapData';
import { ISTANBUL_WORLD_BOUNDS } from './istanbulDistrict';

type CityMapProps = {
  worldPosition: { x: number; z: number };
  yaw: number;
  onFoot: boolean;
  onExpandedChange: (expanded: boolean) => void;
};

const placeGlyph: Record<CityMapPlace['kind'], string> = {
  market: 'M',
  fuel: 'F',
  wash: 'Y',
  dealer: 'G',
  service: 'S',
  landmark: '•',
};

export default function CityMap({ worldPosition, yaw, onFoot, onExpandedChange }: CityMapProps) {
  const [expanded, setExpanded] = useState(false);
  const [view, setView] = useState<CityMapView>('nearby');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasExpandedRef = useRef(false);
  const player = projectCityMapPoint(worldPosition, expanded ? view : 'city', worldPosition);

  useEffect(() => {
    if (!expanded) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setExpanded(false);
        onExpandedChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expanded, onExpandedChange]);
  useEffect(() => {
    if (expanded) {
      wasExpandedRef.current = true;
    } else if (wasExpandedRef.current) {
      wasExpandedRef.current = false;
      triggerRef.current?.focus();
    }
  }, [expanded]);

  const setMapOpen = (next: boolean) => {
    setExpanded(next);
    onExpandedChange(next);
  };

  const mapDrawing = (mapView: CityMapView) => (
    <svg className="city-map-drawing" viewBox="0 0 100 100" role="img" aria-label={mapView === 'nearby' ? 'Yakın çevre şehir planı' : 'İstanbul şehir planı'}>
      <rect className="city-map-land" x="0" y="0" width="100" height="100" />
      {(() => {
        const waterX = projectCityMapPoint({ x: 450, z: 0 }, mapView, worldPosition).x;
        const coastX = projectCityMapPoint({ x: 470, z: 0 }, mapView, worldPosition).x;
        return (
          <>
            <path className="city-map-water" d={`M${waterX} 0H100V100H${waterX}Z`} />
            <path className="city-map-coast" d={`M${coastX} 0V100`} />
          </>
        );
      })()}
      <g className="city-map-streets" aria-label="60 metre aralıklı şehir sokakları">
        {getCityMapStreetCoordinates(mapView, worldPosition).map((coordinate) => {
          const x = projectCityMapPoint({ x: coordinate, z: 0 }, mapView, worldPosition).x;
          const y = projectCityMapPoint({ x: 0, z: coordinate }, mapView, worldPosition).y;
          return (
            <g key={coordinate}>
              <path d={`M${x} 0V100`} />
              <path d={`M0 ${y}H100`} />
            </g>
          );
        })}
      </g>
      <g className="city-map-place-layer">
        {CITY_MAP_PLACES.map((place) => {
          const point = projectCityMapPoint(place, mapView, worldPosition);
          return (
            <g
              key={place.id}
              className={`city-map-pin city-map-pin-${place.kind}`}
              transform={`translate(${point.x} ${point.y})`}
            >
              <circle r={place.kind === 'landmark' ? 1.25 : 1.5} />
              {place.kind !== 'landmark' && (
                <text x="0" y="0.7" textAnchor="middle">{placeGlyph[place.kind]}</text>
              )}
              <title>{place.label}</title>
            </g>
          );
        })}
      </g>
    </svg>
  );

  return (
    <>
      <button
        type="button"
        ref={triggerRef}
        className="world-minimap"
        onClick={() => setMapOpen(true)}
        aria-label="İstanbul haritasını büyüt"
        title="Haritayı büyüt"
        data-testid="button-expand-city-map"
      >
        {mapDrawing('city')}
        <span
          className="minimap-player"
          style={{
            left: `${clampCityMapCoordinate(player.x)}%`,
            top: `${clampCityMapCoordinate(player.y)}%`,
            transform: `translate(-50%,-50%) rotate(${-yaw}rad)`,
          }}
          aria-hidden="true"
        />
        <span className="minimap-caption">{onFoot ? 'YAYA' : 'İSTANBUL'} · {Math.round(worldPosition.x)} / {Math.round(worldPosition.z)}</span>
        <span className="minimap-expand-hint">HARİTA</span>
      </button>
      {expanded && createPortal((
        <div
          className="city-map-backdrop"
          role="presentation"
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setMapOpen(false);
          }}
        >
          <section
            className="city-map-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="city-map-title"
            data-testid="expanded-city-map"
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const focusable = event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
              );
              if (!focusable.length) return;
              const first = focusable[0];
              const last = focusable[focusable.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
              }
            }}
          >
            <header className="city-map-header">
              <div>
                <span className="city-map-eyebrow">
                  {view === 'nearby'
                    ? `YAKIN ÇEVRE · ${CITY_MAP_NEARBY_EXTENT} × ${CITY_MAP_NEARBY_EXTENT} m`
                    : `ŞEHİR REHBERİ · ${ISTANBUL_WORLD_BOUNDS * 2} × ${ISTANBUL_WORLD_BOUNDS * 2} m`}
                </span>
                <h2 id="city-map-title">İstanbul</h2>
                <p>Oyun içi konumlar · {Math.round(worldPosition.x)} m / {Math.round(worldPosition.z)} m</p>
              </div>
              <div className="city-map-header-actions">
                <div className="city-map-view-switch" role="group" aria-label="Harita görünümü">
                  <button type="button" aria-pressed={view === 'nearby'} onClick={() => setView('nearby')} data-testid="button-map-nearby">Yakın</button>
                  <button type="button" aria-pressed={view === 'city'} onClick={() => setView('city')} data-testid="button-map-city">Şehir</button>
                </div>
                <button ref={closeRef} type="button" className="city-map-close" onClick={() => setMapOpen(false)} aria-label="Haritayı kapat" data-testid="button-close-city-map">Kapat <span aria-hidden="true">×</span></button>
              </div>
            </header>
            <div className="city-map-layout">
              <div className="city-map-large">
                {mapDrawing(view)}
                <span
                  className="minimap-player city-map-player"
                  style={{
                    left: `${clampCityMapCoordinate(player.x)}%`,
                    top: `${clampCityMapCoordinate(player.y)}%`,
                    transform: `translate(-50%,-50%) rotate(${-yaw}rad)`,
                  }}
                  aria-label={onFoot ? 'Yaya konumunuz' : 'Araç konumunuz'}
                />
                <span className="city-map-north" aria-hidden="true">K<br />↑</span>
              </div>
              <aside className="city-map-legend" aria-label="Harita işaretleri">
                <h3>Harita işaretleri</h3>
                <ul>
                  <li><i className="legend-symbol legend-player" />{onFoot ? 'Yaya konumu' : 'Araç konumu'}</li>
                  <li><i className="legend-symbol legend-market">M</i>Oto pazarı</li>
                  <li><i className="legend-symbol legend-fuel">F</i>Akaryakıt</li>
                  <li><i className="legend-symbol legend-wash">Y</i>Oto yıkama</li>
                  <li><i className="legend-symbol legend-dealer">G</i>TURBORA Oto Galeri</li>
                  <li><i className="legend-symbol legend-service">S</i>Oto servis</li>
                  <li><i className="legend-symbol legend-landmark" />Galata Kulesi · cami · minare</li>
                  <li><i className="legend-symbol legend-water" />Boğaz kıyısı ve su</li>
                </ul>
                <p className="city-map-note">Sokaklar 60 m aralıkla gösterilir. Harita yalnızca konumu gösterir; sürüş veya kayıt durumunu değiştirmez.</p>
              </aside>
            </div>
          </section>
        </div>
      ), document.body)}
    </>
  );
}
