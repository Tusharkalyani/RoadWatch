import { useCallback, useEffect, useRef, useState } from 'react';

function checkSpeechSupport() {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined'
  );
}

function formatSpokenDefect(defectType) {
  const cleaned = String(defectType || 'road hazard')
    .trim()
    .replace(/_/g, ' ')
    .toLowerCase();
  return cleaned || 'road hazard';
}

function formatSpokenRoad(roadName) {
  if (!roadName) return '';
  const cleaned = String(roadName).trim();
  if (
    !cleaned ||
    cleaned.toLowerCase() === 'unmapped local sector' ||
    cleaned.toLowerCase() === 'unmapped local road'
  ) {
    return '';
  }
  return ` on ${cleaned}`;
}

export function formatAlertPhrase({ severity, defectType, roadName, distanceM }) {
  const sev = String(severity || 'Medium').trim();
  const isCritical = sev.toLowerCase() === 'critical';
  const defect = formatSpokenDefect(defectType);
  const roadClause = formatSpokenRoad(roadName);

  const rawDist = Number(distanceM);
  const roundedDist =
    Number.isFinite(rawDist) && rawDist > 0
      ? Math.max(10, Math.round(rawDist / 10) * 10)
      : 0;
  const distClause =
    roundedDist > 0 ? `${roundedDist} meters ahead` : 'just ahead';

  const prefix = isCritical ? 'Caution:' : 'Heads up:';
  const severityWord = sev.toLowerCase();
  const needsSeverityWord = !defect.includes(severityWord);
  const label = needsSeverityWord ? `${severityWord} ${defect}` : defect;

  return `${prefix} ${label} ${distClause}${roadClause}.`;
}

/**
 * Reusable browser-safe Web Speech API voice alert hook with per-ticket
 * deduplication and priority preemption (Critical speaks immediately; lower
 * severities queue politely).
 */
export default function useVoiceAlerts() {
  const [isSupported] = useState(() => checkSpeechSupport());
  const [isMuted, setIsMuted] = useState(false);

  const isMutedRef = useRef(false);
  const announcedRef = useRef(new Set());
  const activePriorityRef = useRef('none'); // 'none' | 'normal' | 'critical'

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const cancelSpeech = useCallback(() => {
    if (!isSupported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors in restricted browser environments
    }
    activePriorityRef.current = 'none';
  }, [isSupported]);

  const resetAnnounced = useCallback(() => {
    announcedRef.current.clear();
  }, []);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      isMutedRef.current = next;
      if (next) {
        cancelSpeech();
      }
      return next;
    });
  }, [cancelSpeech]);

  /**
   * Call inside a user click gesture (e.g., "Start Drive Mode") so Chrome and
   * Safari unlock Web Speech synthesis for upcoming animation/GPS callbacks.
   */
  const unlockAudio = useCallback(
    (phrase = '') => {
      if (!isSupported) return;
      try {
        const synth = window.speechSynthesis;
        if (typeof synth.resume === 'function') {
          synth.resume();
        }
        if (isMutedRef.current) return;
        const text = phrase || ' ';
        const utter = new window.SpeechSynthesisUtterance(text);
        utter.volume = phrase ? 0.85 : 0;
        utter.rate = 1.05;
        utter.lang = 'en-IN';
        utter.onend = () => {
          if (activePriorityRef.current === 'normal') {
            activePriorityRef.current = 'none';
          }
        };
        synth.speak(utter);
      } catch {
        // Ignore unlock errors on unsupported environments
      }
    },
    [isSupported]
  );

  const speakAlert = useCallback(
    ({ ticketId, severity, defectType, roadName, distanceM }) => {
      if (!ticketId) return false;
      if (announcedRef.current.has(ticketId)) return false;
      if (isMutedRef.current || !isSupported) return false;

      const isCritical =
        String(severity || '').toLowerCase() === 'critical' ||
        String(defectType || '').toLowerCase().includes('cave');

      const phrase = formatAlertPhrase({
        severity: isCritical && !severity ? 'Critical' : severity,
        defectType,
        roadName,
        distanceM,
      });

      try {
        const synth = window.speechSynthesis;
        if (typeof synth.resume === 'function') {
          synth.resume();
        }

        // Critical alerts preempt lower-priority chatter immediately
        if (isCritical && synth.speaking && activePriorityRef.current !== 'critical') {
          synth.cancel();
          activePriorityRef.current = 'none';
        }

        const utterance = new window.SpeechSynthesisUtterance(phrase);
        utterance.lang = 'en-IN';
        utterance.rate = isCritical ? 1.04 : 1.0;
        utterance.pitch = isCritical ? 1.04 : 1.0;
        utterance.volume = 1.0;

        const priority = isCritical ? 'critical' : 'normal';
        utterance.onstart = () => {
          activePriorityRef.current = priority;
        };
        utterance.onend = () => {
          activePriorityRef.current = 'none';
        };
        utterance.onerror = () => {
          activePriorityRef.current = 'none';
        };

        announcedRef.current.add(ticketId);
        synth.speak(utterance);
        return true;
      } catch {
        return false;
      }
    },
    [isSupported]
  );

  // Cancel any active utterance cleanly on unmount
  useEffect(() => {
    return () => {
      if (checkSpeechSupport()) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // noop
        }
      }
    };
  }, []);

  return {
    speakAlert,
    isMuted,
    toggleMute,
    isSupported,
    resetAnnounced,
    unlockAudio,
    cancelSpeech,
  };
}
