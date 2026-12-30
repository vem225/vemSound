import { bandLabel, EQ_FREQUENCIES, MAX_GAIN_DB, MIN_GAIN_DB, PRESETS } from "../lib/equalizer";

type Props = {
  gains: number[];
  enabled: boolean;
  activePresetId: string | null;
  onToggle: (enabled: boolean) => void;
  onGain: (index: number, value: number) => void;
  onPreset: (gains: number[]) => void;
  onReset: () => void;
};

export function EqualizerView({ gains, enabled, activePresetId, onToggle, onGain, onPreset, onReset }: Props) {
  return (
    <div className="equalizer">
      <section className="card eq-card">
        <div className="eq-head">
          <div>
            <h2>Эквалайзер</h2>
            <p className="muted">8 полос, ±12 дБ. Дёшево по нагрузке: один фильтр на полосу.</p>
          </div>
          <label className="switch">
            <input type="checkbox" checked={enabled} onChange={(event) => onToggle(event.target.checked)} />
            <span className="switch-track" aria-hidden="true" />
            <span className="switch-label">{enabled ? "Включён" : "Выключен"}</span>
          </label>
        </div>

        <div className={enabled ? "bands" : "bands disabled"}>
          {EQ_FREQUENCIES.map((hz, index) => {
            const gain = gains[index] ?? 0;
            return (
              <div className="band" key={hz}>
                <span className="band-value">{gain > 0 ? `+${gain}` : gain}</span>
                <input
                  className="band-slider"
                  type="range"
                  min={MIN_GAIN_DB}
                  max={MAX_GAIN_DB}
                  step={0.5}
                  value={gain}
                  aria-label={`Полоса ${bandLabel(hz)} Гц`}
                  onChange={(event) => onGain(index, Number(event.target.value))}
                  onDoubleClick={() => onGain(index, 0)}
                />
                <span className="band-label">{bandLabel(hz)}</span>
              </div>
            );
          })}
        </div>

        <div className="presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={activePresetId === preset.id ? "chip active" : "chip"}
              onClick={() => onPreset(preset.gains)}
            >
              {preset.name}
            </button>
          ))}
          <button type="button" className="chip ghost" onClick={onReset}>
            Сбросить
          </button>
        </div>
        <p className="hint">Двойной клик по ползунку возвращает полосу в 0 дБ.</p>
      </section>

      <section className="card muted-card">
        <h2>Эффекты</h2>
        <ul className="plain-list">
          <li>Пресеты: басы, вокал, рок, электро, ночь — уже готовы.</li>
          <li>Ручная настройка каждой полосы с шагом 0,5 дБ.</li>
          <li>Следующий шаг: нативное ядро на Rust будет обрабатывать звук без Web Audio.</li>
        </ul>
      </section>
    </div>
  );
}
