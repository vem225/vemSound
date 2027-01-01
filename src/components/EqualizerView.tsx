import { useRef, useState } from "react";
import { bandLabel, EQ_FREQUENCIES, MAX_GAIN_DB, MIN_GAIN_DB, PRESETS, type EqPreset } from "../lib/equalizer";
import { saveTextFile } from "../lib/files";

type Props = {
  gains: number[];
  enabled: boolean;
  activePresetId: string | null;
  customPresets: EqPreset[];
  onToggle: (enabled: boolean) => void;
  onGain: (index: number, value: number) => void;
  onPreset: (gains: number[]) => void;
  onReset: () => void;
  onSavePreset: (name: string) => string | null;
  onDeletePreset: (id: string) => void;
  onImportPresets: (presets: EqPreset[]) => number;
};

function ResponseCurve({ gains, enabled }: { gains: number[]; enabled: boolean }) {
  const width = 560;
  const height = 110;
  const pad = 14;
  const points = EQ_FREQUENCIES.map((hz, index) => {
    const x = pad + (index / (EQ_FREQUENCIES.length - 1)) * (width - pad * 2);
    const value = enabled ? gains[index] ?? 0 : 0;
    const y = height / 2 - (value / MAX_GAIN_DB) * (height / 2 - pad);
    return { x, y, hz };
  });
  let line = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const mid = (prev.x + cur.x) / 2;
    line += ` C ${mid} ${prev.y}, ${mid} ${cur.y}, ${cur.x} ${cur.y}`;
  }
  const area = `${line} L ${points[points.length - 1].x} ${height - pad} L ${points[0].x} ${height - pad} Z`;

  return (
    <div className={enabled ? "eq-curve-wrap" : "eq-curve-wrap disabled"}>
      <svg className="eq-curve" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Кривая эквалайзера">
        <defs>
          <linearGradient id="eqCurveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="rgba(139, 92, 246, 0.38)" />
            <stop offset="100%" stopColor="rgba(34, 211, 238, 0.02)" />
          </linearGradient>
          <linearGradient id="eqCurveLine" x1="0" x2="1">
            <stop offset="0%" stopColor="#a78bfa" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <line x1={pad} y1={height / 2} x2={width - pad} y2={height / 2} stroke="rgba(255,255,255,0.12)" strokeDasharray="4 4" />
        <path d={area} fill="url(#eqCurveFill)" />
        <path d={line} fill="none" stroke="url(#eqCurveLine)" strokeWidth="2.5" strokeLinecap="round" />
        {points.map((point) => (
          <circle key={point.hz} cx={point.x} cy={point.y} r="3.5" fill="#fff" stroke="#8b5cf6" strokeWidth="1.5" />
        ))}
      </svg>
      <div className="eq-curve-labels">
        {EQ_FREQUENCIES.map((hz) => (
          <span key={hz}>{bandLabel(hz)}</span>
        ))}
      </div>
    </div>
  );
}

export function EqualizerView({
  gains,
  enabled,
  activePresetId,
  customPresets,
  onToggle,
  onGain,
  onPreset,
  onReset,
  onSavePreset,
  onDeletePreset,
  onImportPresets,
}: Props) {
  const [presetName, setPresetName] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const importInput = useRef<HTMLInputElement>(null);

  const savePreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setPresetName("");
    setMessage(`Пресет «${trimmed}» сохранён.`);
  };

  const exportPresets = async () => {
    const content = JSON.stringify({ version: 1, presets: customPresets }, null, 2);
    try {
      const saved = await saveTextFile("vemsound-eq-presets.json", content);
      setMessage(saved ? "Пресеты сохранены в файл." : null);
    } catch {
      setMessage("Не удалось сохранить пресеты.");
    }
  };

  const importFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object" && Array.isArray((parsed as { presets?: unknown }).presets)
          ? ((parsed as { presets: unknown[] }).presets as unknown[])
          : null;
      if (!list) {
        setMessage("В файле нет пресетов.");
        return;
      }
      const added = onImportPresets(list as EqPreset[]);
      setMessage(added > 0 ? `Добавлено пресетов: ${added}.` : "Подходящих пресетов не найдено.");
    } catch {
      setMessage("Не удалось прочитать файл пресетов.");
    }
  };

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

        <ResponseCurve gains={gains} enabled={enabled} />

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
          {customPresets.map((preset) => (
            <span key={preset.id} className={activePresetId === preset.id ? "chip custom active" : "chip custom"}>
              <button type="button" className="chip-main" onClick={() => onPreset(preset.gains)}>
                {preset.name}
              </button>
              <button
                type="button"
                className="chip-x"
                title="Удалить пресет"
                aria-label={`Удалить пресет ${preset.name}`}
                onClick={() => onDeletePreset(preset.id)}
              >
                ×
              </button>
            </span>
          ))}
          <button type="button" className="chip ghost" onClick={onReset}>
            Сбросить
          </button>
        </div>

        <div className="eq-save-row">
          <input
            type="text"
            placeholder="Название своего пресета"
            value={presetName}
            maxLength={40}
            onChange={(event) => setPresetName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") savePreset();
            }}
          />
          <button type="button" className="btn small" disabled={!presetName.trim()} onClick={savePreset}>
            Сохранить пресет
          </button>
          <button type="button" className="btn small" disabled={customPresets.length === 0} onClick={() => void exportPresets()}>
            Экспорт
          </button>
          <button type="button" className="btn small" onClick={() => importInput.current?.click()}>
            Импорт
          </button>
          <input
            ref={importInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void importFile(file);
              event.target.value = "";
            }}
          />
        </div>

        {message && <p className="notice">{message}</p>}
        <p className="hint">Двойной клик по ползунку возвращает полосу в 0 дБ. Свои пресеты сохраняются на устройстве.</p>
      </section>

      <section className="card muted-card">
        <h2>Эффекты</h2>
        <ul className="plain-list">
          <li>Пресеты: басы, вокал, рок, электро, ночь — уже готовы.</li>
          <li>Свои пресеты с названием, экспорт и импорт в JSON.</li>
          <li>Кривая показывает, как настройки меняют громкость частот.</li>
          <li>Ручная настройка каждой полосы с шагом 0,5 дБ.</li>
        </ul>
      </section>
    </div>
  );
}
