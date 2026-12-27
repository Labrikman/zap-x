import React, { useEffect, useRef, useState } from 'react';
import {
  bufferToBase64Wav,
  decodeSlotToBuffer,
  exportBankJson,
  loadBankFromStorage,
  saveBankToStorage,
} from '../audio/sampleBank';

export default function SampleBankBar({ audioCtx, currentBuffer, currentBaseFreq, onSelectSlot }) {
  const [slots, setSlots] = useState(() => loadBankFromStorage());
  const [activeId, setActiveId] = useState(null);
  const [storageWarning, setStorageWarning] = useState(false);
  const fileInputRef = useRef(null);
  const jsonInputRef = useRef(null);

  useEffect(() => {
    const ok = saveBankToStorage(slots);
    setStorageWarning(!ok);
  }, [slots]);

  const handleSaveCurrent = () => {
    if (!currentBuffer) return;
    const slot = {
      id: `slot_${Date.now()}`,
      name: `ZAP_${slots.length + 1}`,
      baseFreq: currentBaseFreq || 440,
      wavBase64: bufferToBase64Wav(currentBuffer),
    };
    setSlots((prev) => [...prev, slot]);
    setActiveId(slot.id);
  };

  const handleSelect = async (slot) => {
    setActiveId(slot.id);
    if (!audioCtx) return;
    const buffer = await decodeSlotToBuffer(audioCtx, slot);
    onSelectSlot(buffer, slot.baseFreq, slot.name);
  };

  const handleImportAudio = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !audioCtx) return;
    const arrayBuf = await file.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuf);
    const slot = {
      id: `slot_${Date.now()}`,
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 14),
      baseFreq: currentBaseFreq || 440,
      wavBase64: bufferToBase64Wav(decoded),
    };
    setSlots((prev) => [...prev, slot]);
    setActiveId(slot.id);
    onSelectSlot(decoded, slot.baseFreq, slot.name);
    e.target.value = '';
  };

  const handleImportJson = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed?.slots)) {
      setSlots((prev) => [...prev, ...parsed.slots]);
    }
    e.target.value = '';
  };

  const handleDelete = (id) => {
    setSlots((prev) => prev.filter((s) => s.id !== id));
    if (activeId === id) setActiveId(null);
  };

  return (
    <div className="zapx-bank">
      <div className="zapx-bank-actions">
        <button type="button" onClick={handleSaveCurrent} disabled={!currentBuffer}>
          + SAVE CURRENT
        </button>
        <button type="button" onClick={() => fileInputRef.current?.click()}>
          IMPORT AUDIO
        </button>
        <button type="button" onClick={() => exportBankJson(slots)} disabled={!slots.length}>
          EXPORT JSON
        </button>
        <button type="button" onClick={() => jsonInputRef.current?.click()}>
          IMPORT JSON
        </button>
        <input ref={fileInputRef} type="file" accept="audio/*" hidden onChange={handleImportAudio} />
        <input ref={jsonInputRef} type="file" accept="application/json" hidden onChange={handleImportJson} />
      </div>

      {storageWarning && (
        <p className="zapx-bank-warn">localStorage plein : exporte en JSON ou garde des samples courts.</p>
      )}

      <div className="zapx-bank-list">
        {slots.map((slot) => (
          <div key={slot.id} className={`zapx-slot ${slot.id === activeId ? 'is-active' : ''}`}>
            <button type="button" onClick={() => handleSelect(slot)}>
              {slot.name} ({Math.round(slot.baseFreq)}Hz)
            </button>
            <button type="button" aria-label="Supprimer" onClick={() => handleDelete(slot.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
  <SampleBankBar
  audioCtx={audioCtxRef.current}
  currentBuffer={sampleBuffer}
  currentBaseFreq={baseFreq}
  onSelectSlot={(buf, freq) => {
    setSampleBuffer(buf);
    setBaseFreq(freq);
  }}
/>
    </div>
    
  );
  
}
