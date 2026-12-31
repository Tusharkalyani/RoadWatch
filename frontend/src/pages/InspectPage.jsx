import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { AnimatePresence, motion } from 'framer-motion';
import {
  UploadCloud,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  MapPin,
  RotateCcw,
  ShieldCheck,
  Info,
  Edit3,
  UserCheck,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { useRoadWatch } from '../context/RoadWatchContext';
import { resolveEvidenceUrl, FALLBACK_EVIDENCE_FRAME } from '../utils/imageFallback';
import Breadcrumbs from '../components/Breadcrumbs';
import DetectionBadges from '../components/DetectionBadges';
import { stepSwapVariants } from '../utils/motion';
import {
  SEVERITY_BADGES,
  TRAINED_AI_CANONICAL_CLASSES,
  USER_REPORTABLE_CLASSES,
  casePath,
  formatAiConfidence,
  roadPath,
} from '../utils/navigation';

const SEVERITY_OPTIONS = ['Low', 'Medium', 'High', 'Critical'];

const SLA_HOURS_BY_SEVERITY = {
  Critical: 48,
  High: 168,
  Medium: 360,
  Low: 720,
};

export default function InspectPage() {
  const [searchParams] = useSearchParams();
  const queryRoadId = searchParams.get('roadId');

  const {
    currentRegion,
    roads,
    prefilledRoadForInspect,
    setPrefilledRoadForInspect,
    submitComplaint,
  } = useRoadWatch();

  // Step 1: Upload & corridor inputs
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [selectedRoadId, setSelectedRoadId] = useState('');
  const [latitude, setLatitude] = useState(currentRegion === 'MP' ? 23.0775 : 12.945);
  const [longitude, setLongitude] = useState(currentRegion === 'MP' ? 76.8513 : 77.585);
  const [lockedToQueryRoad, setLockedToQueryRoad] = useState(false);

  // Step 1 -> Step 2: Side-effect-free AI analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null); // response from POST /api/inspect/analyze
  const [error, setError] = useState(null);

  // Step 2: Review & confirm form state
  const [reviewedDefect, setReviewedDefect] = useState('Pothole');
  const [reviewedSeverity, setReviewedSeverity] = useState('Medium');
  const [manualMode, setManualMode] = useState(false);
  const [reviewNotes, setReviewNotes] = useState('');
  const [filing, setFiling] = useState(false);

  // Step 3: Official DB receipt after confirmation
  const [filedResult, setFiledResult] = useState(null);

  // Live trained model classes from analysis or safe default
  const supportedCanonicalClasses = useMemo(() => {
    if (analysis?.supported_canonical_classes?.length) {
      return analysis.supported_canonical_classes;
    }
    return TRAINED_AI_CANONICAL_CLASSES;
  }, [analysis]);

  const reportableClasses = useMemo(() => {
    if (analysis?.user_reportable_classes?.length) {
      return analysis.user_reportable_classes;
    }
    return USER_REPORTABLE_CLASSES;
  }, [analysis]);

  // Clean up local object URLs
  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Initialize road selection from ?roadId=... > prefilledRoadForInspect > first road
  useEffect(() => {
    if (roads.length === 0) return;

    if (queryRoadId) {
      const matched = roads.find((r) => String(r.id) === String(queryRoadId));
      if (matched) {
        setSelectedRoadId(matched.id);
        setLockedToQueryRoad(true);
        if (matched.coordinates && matched.coordinates.length > 0) {
          const mid = matched.coordinates[Math.floor(matched.coordinates.length / 2)];
          setLatitude(Number(mid[0]));
          setLongitude(Number(mid[1]));
        }
        return;
      }
    }

    if (prefilledRoadForInspect) {
      setSelectedRoadId(prefilledRoadForInspect.id);
      if (
        prefilledRoadForInspect.coordinates &&
        prefilledRoadForInspect.coordinates.length > 0
      ) {
        const mid =
          prefilledRoadForInspect.coordinates[
            Math.floor(prefilledRoadForInspect.coordinates.length / 2)
          ];
        setLatitude(Number(mid[0]));
        setLongitude(Number(mid[1]));
      }
      return;
    }

    const stillExists = roads.some((r) => String(r.id) === String(selectedRoadId));
    if (!selectedRoadId || !stillExists) {
      const defaultRoad = roads[0];
      setSelectedRoadId(defaultRoad.id);
      if (defaultRoad.coordinates && defaultRoad.coordinates.length > 0) {
        const mid =
          defaultRoad.coordinates[Math.floor(defaultRoad.coordinates.length / 2)];
        setLatitude(Number(mid[0]));
        setLongitude(Number(mid[1]));
      }
    }
  }, [queryRoadId, prefilledRoadForInspect, roads]);

  const handleRoadChange = (e) => {
    const roadId = parseInt(e.target.value, 10);
    setSelectedRoadId(roadId);
    setLockedToQueryRoad(false);
    const matched = roads.find((r) => r.id === roadId);
    if (matched) {
      setPrefilledRoadForInspect(matched);
      if (matched.coordinates && matched.coordinates.length > 0) {
        const mid = matched.coordinates[Math.floor(matched.coordinates.length / 2)];
        setLatitude(Number(mid[0]));
        setLongitude(Number(mid[1]));
      }
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setAnalysis(null);
      setFiledResult(null);
      setManualMode(false);
      setError(null);
    }
  };

  const handleDiscardAndReset = () => {
    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setAnalysis(null);
    setFiledResult(null);
    setManualMode(false);
    setReviewNotes('');
    setError(null);
  };

  // Step 1: Side-effect-free analyze call (NEVER creates a DB complaint)
  const handleAnalyze = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please upload a road photo to run the AI inspection scan.');
      return;
    }

    setAnalyzing(true);
    setError(null);
    setFiledResult(null);
    setManualMode(false);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await axios.post('/api/inspect/analyze', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const data = res.data;
      setAnalysis(data);

      if (data?.detected) {
        setReviewedDefect(data.primary_defect || data.primary_damage || 'Pothole');
        setReviewedSeverity(data.severity || 'Medium');
      } else {
        setReviewedDefect('Road Cave-in');
        setReviewedSeverity('Medium');
      }
    } catch (err) {
      setError(
        err?.response?.data?.detail ||
          'Could not reach the AI analysis endpoint. Verify FastAPI is running on port 8000.'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  // Derive honest detection_source tag dynamically as user reviews/edits
  const effectiveSourceMeta = useMemo(() => {
    if (!analysis) {
      return { source: 'User-Reported', aiConfidence: null, needsReview: false };
    }
    if (!analysis.detected || manualMode) {
      return { source: 'User-Reported', aiConfidence: null, needsReview: false };
    }

    const pickedOutsideTrained = !supportedCanonicalClasses.includes(reviewedDefect);
    if (pickedOutsideTrained) {
      return { source: 'User-Reported', aiConfidence: null, needsReview: false };
    }

    const unchangedDefect = reviewedDefect === (analysis.primary_defect || analysis.primary_damage);
    const unchangedSeverity = reviewedSeverity === analysis.severity;
    if (unchangedDefect && unchangedSeverity) {
      return {
        source: 'AI-Detected',
        aiConfidence: analysis.confidence,
        needsReview: Boolean(analysis.needs_human_review),
      };
    }

    return {
      source: 'AI-Assisted (User Edited)',
      aiConfidence: analysis.confidence,
      needsReview: Boolean(analysis.needs_human_review),
    };
  }, [analysis, manualMode, reviewedDefect, reviewedSeverity, supportedCanonicalClasses]);

  // Step 2: Explicit confirmation saves complaint to DB via POST /api/complaints
  const handleConfirmFile = async () => {
    if (filing) return;
    setFiling(true);
    setError(null);

    const payload = {
      road_id: selectedRoadId ? Number(selectedRoadId) : undefined,
      region: currentRegion,
      damage_type: reviewedDefect,
      severity: reviewedSeverity,
      latitude: Number(latitude),
      longitude: Number(longitude),
      detection_source: effectiveSourceMeta.source,
      needs_human_review: effectiveSourceMeta.needsReview,
      ai_confidence: effectiveSourceMeta.aiConfidence,
      confidence: effectiveSourceMeta.aiConfidence ?? 0,
      evidence_image_url:
        analysis?.annotated_image_url || analysis?.evidence_image_url || undefined,
      resolution_notes: reviewNotes.trim() || undefined,
      status: 'Open',
    };

    const res = await submitComplaint(payload);
    setFiling(false);

    if (res.ok) {
      setFiledResult(res.data);
      setAnalysis(null);
      setManualMode(false);
      setReviewNotes('');
    } else {
      setError(res.error || 'Could not save complaint to database.');
    }
  };

  const selectedRoadObj = roads.find((r) => String(r.id) === String(selectedRoadId));

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-8">
      <Breadcrumbs
        items={[
          { label: 'Portal', to: '/' },
          { label: 'AI Damage Inspector' },
        ]}
      />

      {/* Editorial Header */}
      <div className="text-center space-y-2 pb-6 border-b border-[#E2E8F0]">
        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#0F2342] text-white text-[10px] font-mono font-bold tracking-widest uppercase">
          2-Step Review-Before-File Audit
        </div>
        <h1 className="text-3xl sm:text-4xl font-serif font-bold text-[#0F2342] tracking-tight">
          AI Road Damage Inspector
        </h1>
        <p className="text-xs text-[#64748B] max-w-xl mx-auto leading-relaxed">
          Upload a road photo to preview YOLOv8 detections first — <strong className="text-[#0F2342]">nothing is saved</strong> to the database until you review and confirm filing.
        </p>
        <div className="inline-flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[10px] font-mono text-[#64748B]">
          <span>Trained AI classes (`best.pt`):</span>
          {TRAINED_AI_CANONICAL_CLASSES.map((cls) => (
            <span
              key={cls}
              className="px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#0F2342] font-semibold"
            >
              {cls}
            </span>
          ))}
        </div>
      </div>

      {/* Stepper Indicator */}
      <div className="flex items-center justify-center gap-2 sm:gap-4 text-[11px] font-mono">
        {[
          { num: 1, label: 'Upload & Scan', active: !analysis && !filedResult, done: Boolean(analysis || filedResult) },
          { num: 2, label: 'Review & Confirm', active: Boolean(analysis && !filedResult), done: Boolean(filedResult) },
          { num: 3, label: 'Official Receipt', active: Boolean(filedResult), done: Boolean(filedResult) },
        ].map((step, idx) => (
          <React.Fragment key={step.num}>
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border ${
                step.active
                  ? 'bg-[#0F2342] text-white border-[#0F2342] font-bold'
                  : step.done
                  ? 'bg-emerald-50 text-[#107548] border-emerald-200 font-semibold'
                  : 'bg-white text-[#94A3B8] border-[#E2E8F0]'
              }`}
            >
              <span>{step.num}</span>
              <span className="hidden sm:inline">{step.label}</span>
            </div>
            {idx < 2 && <span className="w-5 h-px bg-[#CBD5E1]" aria-hidden="true" />}
          </React.Fragment>
        ))}
      </div>

      {/* Step 1: Input Form (shown before analysis or while reviewing so user can pick another) */}
      <AnimatePresence mode="wait">
      {!analysis && !filedResult && (
        <motion.form
          key="inspect-step-1"
          variants={stepSwapVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          onSubmit={handleAnalyze}
          className="bg-white p-6 sm:p-8 rounded-xl border border-[#E2E8F0] shadow-sm space-y-6"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-[#0F2342]">
              Step 1 — Upload Surface Photo &amp; Select Corridor
            </span>
            <span className="text-[11px] text-[#64748B] font-mono">
              Zero DB write on scan
            </span>
          </div>

          {/* Dashed-Gold Dropzone */}
          <div className="relative border-2 border-dashed border-[#B48A3E]/40 hover:border-[#B48A3E] bg-[#FAF9F6] p-6 text-center rounded-xl transition-colors">
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
            {previewUrl ? (
              <div className="space-y-2">
                <img
                  src={previewUrl}
                  alt="Uploaded Defect Preview"
                  className="max-h-56 rounded-lg mx-auto object-contain border border-[#E2E8F0] shadow-xs"
                />
                <div className="text-xs text-[#64748B] font-mono">
                  {selectedFile?.name || 'Inspection Image Loaded'} • Click or drop to replace
                </div>
              </div>
            ) : (
              <div className="py-5 space-y-2">
                <UploadCloud className="w-9 h-9 text-[#B48A3E] mx-auto" />
                <p className="text-xs font-semibold text-[#0F2342]">
                  Tap to take or select a road photo, or drag and drop
                </p>
                <p className="text-[11px] text-[#64748B]">
                  Supports JPG, PNG, WebP (up to 8 MB)
                </p>
              </div>
            )}
          </div>

          {/* Corridor & GPS Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 pt-1">
            <div className="sm:col-span-7 space-y-1">
              <label className="text-xs font-semibold text-[#64748B] block">
                Monitored Road Corridor
                {lockedToQueryRoad && selectedRoadObj && (
                  <span className="ml-2 text-[10px] font-mono text-[#B48A3E]">
                    (Pre-selected)
                  </span>
                )}
              </label>
              <select
                value={selectedRoadId}
                onChange={handleRoadChange}
                className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342] font-medium"
              >
                {roads.map((r) => (
                  <option key={r.id} value={r.id}>
                    [{r.road_type}] {r.name} (RHI {r.road_health_score})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-5 grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#64748B] block">
                  Latitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={latitude}
                  onChange={(e) => setLatitude(parseFloat(e.target.value))}
                  className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded px-2.5 py-2 text-xs font-mono text-[#0F2342] focus:outline-none focus:border-[#0F2342] tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#64748B] block">
                  Longitude
                </label>
                <input
                  type="number"
                  step="0.0001"
                  value={longitude}
                  onChange={(e) => setLongitude(parseFloat(e.target.value))}
                  className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded px-2.5 py-2 text-xs font-mono text-[#0F2342] focus:outline-none focus:border-[#0F2342] tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="p-3 rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] flex items-start gap-2 text-[11px] text-[#64748B]">
            <Info className="w-4 h-4 text-[#B48A3E] shrink-0 mt-0.5" />
            <span>
              <strong className="text-[#0F2342]">AI Scope Honesty:</strong> The trained YOLOv8 model only detects <strong>Pothole</strong>, <strong>Crack</strong> (longitudinal, transverse, alligator), and <strong>Missing Signage</strong> (`road_marking_blur`). Defects like <em>Road Cave-in</em> or <em>Waterlogging</em> can be filed manually in Step 2 as <span className="font-mono">User-Reported</span>.
            </span>
          </div>

          {error && (
            <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Subtle Scanning Shimmer Progress Bar while YOLOv8 runs */}
          <AnimatePresence>
            {analyzing && (
              <motion.div
                key="yolo-scan-progress"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] font-mono text-[#0F2342]">
                  <span>Running YOLOv8 surface-defect inference…</span>
                  <span className="text-[#B48A3E] font-semibold">Preview Mode</span>
                </div>
                <div className="w-full h-1.5 rounded-full rw-scan-bar" />
              </motion.div>
            )}
          </AnimatePresence>

          {/* Single Primary CTA */}
          <button
            type="submit"
            disabled={analyzing || !selectedFile}
            className="w-full py-3.5 px-6 rounded-lg text-xs font-bold uppercase tracking-wider bg-[#0F2342] hover:bg-[#162D4F] text-white transition-colors shadow-sm flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {analyzing ? (
              <>
                <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Scanning Image with YOLOv8 (Preview Only)...</span>
              </>
            ) : (
              <>
                <Cpu className="w-4 h-4 text-[#B48A3E]" />
                <span>Analyze Image</span>
              </>
            )}
          </button>
        </motion.form>
      )}

      {/* Step 2: Review & Confirm Panel (Before Saving Anything to DB) */}
      {analysis && !filedResult && (
        <motion.div
          key="inspect-step-2"
          variants={stepSwapVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="bg-white p-6 sm:p-8 rounded-xl border border-[#B48A3E]/50 shadow-sm space-y-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E2E8F0]">
            <div className="space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
                Step 2 — Preview Ready (Not Yet Saved)
              </span>
              <h2 className="text-xl font-serif font-bold text-[#0F2342]">
                {analysis.detected
                  ? 'Review AI Detection & Confirm Filing'
                  : 'No Road Damage Detected'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <DetectionBadges
                source={effectiveSourceMeta.source}
                needsHumanReview={effectiveSourceMeta.needsReview}
              />
            </div>
          </div>

          {/* CASE A: AI Detected Damage */}
          {analysis.detected && (
            <>
              {/* Prominent Low-Confidence Guardrail Banner */}
              {analysis.needs_human_review && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-0.5">
                    <div className="font-bold">
                      Low Confidence — Flagged for Human Review
                    </div>
                    <p className="text-[11px] text-amber-900 leading-relaxed">
                      Model confidence is{' '}
                      <strong className="font-mono">
                        {((analysis.confidence || 0) * 100).toFixed(1)}%
                      </strong>{' '}
                      (below the 45% verification threshold). Automatic severity has been capped at{' '}
                      <strong className="font-mono">{analysis.severity}</strong>
                      {analysis.severity_capped && analysis.raw_severity
                        ? ` (down from raw ${analysis.raw_severity})`
                        : ''}{' '}
                      pending human review.
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                <div className="md:col-span-5 space-y-2">
                  <div className="rounded-lg overflow-hidden border border-[#E2E8F0] bg-slate-900/5 relative">
                    <img
                      src={resolveEvidenceUrl(analysis.annotated_image_url)}
                      alt="YOLOv8 Preview"
                      className="w-full max-h-64 object-contain mx-auto"
                      onError={(e) => {
                        e.target.onerror = null;
                        e.target.src = previewUrl || FALLBACK_EVIDENCE_FRAME;
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-[#64748B] tabular-nums">
                    <span>Conf: {((analysis.confidence || 0) * 100).toFixed(1)}%</span>
                    <span>Area: {analysis.area_percentage}%</span>
                    <span>{analysis.detections?.length || 0} box(es)</span>
                  </div>
                </div>

                <div className="md:col-span-7 space-y-4">
                  <div className="p-3.5 rounded-lg bg-[#FAF9F6] border border-[#E2E8F0] text-xs space-y-1.5">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#64748B]">Proposed Road Corridor</span>
                      <span className="font-semibold text-[#0F2342] text-right">
                        {selectedRoadObj?.name || 'Nearest Mapped Road'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#64748B]">AI Raw Detection</span>
                      <span className="font-mono font-bold text-[#0F2342]">
                        {analysis.primary_defect}
                        {analysis.subtype && analysis.subtype !== analysis.primary_defect
                          ? ` (${analysis.subtype})`
                          : ''}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-[#64748B]">Proposed Severity &amp; SLA</span>
                      <span className="font-mono font-bold text-[#B48A3E]">
                        {analysis.severity} ({analysis.sla_hours}h SLA)
                      </span>
                    </div>
                  </div>

                  {/* Editable Defect & Severity Overrides */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] flex items-center gap-1">
                        <Edit3 className="w-3 h-3 text-[#B48A3E]" />
                        <span>Defect Type</span>
                      </label>
                      <select
                        value={reviewedDefect}
                        onChange={(e) => setReviewedDefect(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs font-semibold text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                      >
                        {reportableClasses.map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                            {!supportedCanonicalClasses.includes(cls) ? ' (Manual / User-Reported)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                        Severity Level
                      </label>
                      <select
                        value={reviewedSeverity}
                        onChange={(e) => setReviewedSeverity(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs font-semibold text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                      >
                        {SEVERITY_OPTIONS.map((sev) => (
                          <option key={sev} value={sev}>
                            {sev} ({SLA_HOURS_BY_SEVERITY[sev]}h SLA)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                      Optional Field Note
                    </label>
                    <input
                      type="text"
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="e.g., Near bus stop kerb, deep edge break..."
                      className="w-full bg-[#FAF9F6] border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                    />
                  </div>
                </div>
              </div>
            </>
          )}

          {/* CASE B: AI Detected NO Damage */}
          {!analysis.detected && (
            <div className="space-y-5">
              <div className="p-5 rounded-xl bg-[#FAF9F6] border border-[#CBD5E1] flex flex-col sm:flex-row gap-4 items-center">
                <img
                  src={previewUrl || resolveEvidenceUrl(analysis.annotated_image_url)}
                  alt="Uploaded road preview"
                  className="w-full sm:w-44 h-36 object-cover rounded-lg border border-[#E2E8F0] shrink-0"
                />
                <div className="space-y-2 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0F2342]">
                    <ShieldCheck className="w-4 h-4 text-[#64748B]" />
                    <span>{analysis.message || 'No road damage detected in this image.'}</span>
                  </div>
                  <p className="text-xs text-[#64748B] leading-relaxed">
                    YOLOv8 found zero defects above the {(analysis.min_detection_conf ?? 0.25) * 100}% detection floor.{' '}
                    <strong className="text-[#0F2342]">No complaint has been saved to the database.</strong>
                  </p>
                  {!manualMode && (
                    <button
                      type="button"
                      onClick={() => setManualMode(true)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-[#FDF8EE] border border-[#CBD5E1] hover:border-[#B48A3E] text-xs font-semibold text-[#0F2342] transition-colors cursor-pointer"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-[#B48A3E]" />
                      <span>Don&apos;t see it detected? Report manually (User-Reported)</span>
                    </button>
                  )}
                </div>
              </div>

              {manualMode && (
                <div className="p-4 rounded-xl bg-[#FDF8EE]/60 border border-[#B48A3E]/40 space-y-4 animate-fade-in">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#0F2342]">
                      Manual Report Details (Tagged <span className="font-mono">User-Reported</span> · AI Confidence: <span className="font-mono">null</span>)
                    </span>
                    <button
                      type="button"
                      onClick={() => setManualMode(false)}
                      className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F2342] cursor-pointer"
                    >
                      Cancel manual report
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                        Defect Type
                      </label>
                      <select
                        value={reviewedDefect}
                        onChange={(e) => setReviewedDefect(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs font-semibold text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                      >
                        {reportableClasses.map((cls) => (
                          <option key={cls} value={cls}>
                            {cls}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] block">
                        Estimated Severity
                      </label>
                      <select
                        value={reviewedSeverity}
                        onChange={(e) => setReviewedSeverity(e.target.value)}
                        className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs font-semibold text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                      >
                        {SEVERITY_OPTIONS.map((sev) => (
                          <option key={sev} value={sev}>
                            {sev} ({SLA_HOURS_BY_SEVERITY[sev]}h SLA)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <input
                    type="text"
                    value={reviewNotes}
                    onChange={(e) => setReviewNotes(e.target.value)}
                    placeholder="Describe the visible road hazard (optional)"
                    className="w-full bg-white border border-[#CBD5E1] rounded-lg px-3 py-2 text-xs text-[#0F2342] focus:outline-none focus:border-[#0F2342]"
                  />
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Bar: Confirm vs Discard */}
          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              onClick={handleDiscardAndReset}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-white hover:bg-slate-50 border border-[#CBD5E1] text-xs font-semibold text-[#0F2342] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Discard / Upload Another</span>
            </button>

            {(analysis.detected || manualMode) && (
              <button
                type="button"
                disabled={filing}
                onClick={handleConfirmFile}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0F2342] hover:bg-[#162D4F] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
              >
                {filing ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Saving Official Filing...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-[#B48A3E]" />
                    <span>Confirm &amp; File Complaint</span>
                  </>
                )}
              </button>
            )}
          </div>
        </motion.div>
      )}

      {/* Step 3: Official Filed Receipt */}
      {filedResult?.complaint && (
        <motion.div
          key="inspect-step-3"
          variants={stepSwapVariants}
          initial="initial"
          animate="animate"
          exit="exit"
          className="bg-white p-6 sm:p-8 rounded-xl border border-emerald-300 shadow-sm space-y-6"
        >
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-[#107548] shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-950 space-y-0.5">
                <div className="font-bold">
                  Ticket <span className="font-mono">{filedResult.complaint.tracking_id}</span>{' '}
                  filed &amp; synced across RoadWatch
                </div>
                <div className="text-[11px] text-emerald-800">
                  {filedResult.updated_road
                    ? `${filedResult.updated_road.name} RHI updated to ${filedResult.updated_road.road_health_score}/100 (${filedResult.updated_road.dlp_status})`
                    : 'All KPIs, maps, and ledgers have been recalculated.'}
                </div>
              </div>
            </div>
            <Link
              to={casePath(filedResult.complaint.tracking_id)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#107548] hover:bg-[#0D603B] text-white text-xs font-bold whitespace-nowrap transition-colors"
            >
              <span>Open Case File</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
            <div>
              <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#B48A3E] block">
                Official Receipt Issued
              </span>
              <h2 className="text-lg font-serif font-bold text-[#0F2342]">
                Statutory Defect Audit Dossier
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <DetectionBadges
                source={filedResult.complaint.detection_source}
                needsHumanReview={filedResult.complaint.needs_human_review}
              />
              <span
                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded border ${
                  SEVERITY_BADGES[filedResult.complaint.severity] || SEVERITY_BADGES.Medium
                }`}
              >
                {filedResult.complaint.severity}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
            <div className="md:col-span-5">
              <div className="rounded-lg overflow-hidden border border-[#E2E8F0] bg-slate-900/5">
                <img
                  src={resolveEvidenceUrl(filedResult.complaint.evidence_image_url)}
                  alt="Filed evidence"
                  className="w-full max-h-56 object-contain mx-auto"
                  onError={(e) => {
                    e.target.onerror = null;
                    e.target.src = FALLBACK_EVIDENCE_FRAME;
                  }}
                />
              </div>
            </div>
            <div className="md:col-span-7 border border-[#E2E8F0] rounded-lg overflow-hidden divide-y divide-[#E2E8F0] text-xs">
              <div className="flex justify-between gap-2 p-2.5 bg-[#FAF9F6]">
                <span className="text-[#64748B]">Tracking ID</span>
                <Link
                  to={casePath(filedResult.complaint.tracking_id)}
                  className="font-mono font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline"
                >
                  {filedResult.complaint.tracking_id}
                </Link>
              </div>
              <div className="flex justify-between gap-2 p-2.5 bg-white">
                <span className="text-[#64748B]">Defect Class</span>
                <span className="font-bold text-[#0F2342]">{filedResult.complaint.damage_type}</span>
              </div>
              <div className="flex justify-between gap-2 p-2.5 bg-[#FAF9F6]">
                <span className="text-[#64748B]">AI Confidence</span>
                <span className="font-mono font-bold text-[#B48A3E]">
                  {formatAiConfidence(filedResult.complaint)}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:justify-between gap-1 p-2.5 bg-white">
                <span className="text-[#64748B] shrink-0">Routed Authority</span>
                <span className="font-semibold text-[#0F2342] sm:text-right break-words">
                  {filedResult.complaint.routed_authority}
                </span>
              </div>
              {filedResult.updated_road && (
                <div className="flex justify-between gap-2 p-2.5 bg-[#FAF9F6]">
                  <span className="text-[#64748B]">Updated Road RHI</span>
                  <Link
                    to={roadPath(filedResult.updated_road.id)}
                    className="font-mono font-bold text-[#0F2342] hover:text-[#B48A3E] hover:underline tabular-nums"
                  >
                    {filedResult.updated_road.road_health_score}/100 · {filedResult.updated_road.dlp_status}
                  </Link>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E2E8F0] text-xs">
            <button
              type="button"
              onClick={handleDiscardAndReset}
              className="inline-flex items-center gap-1.5 font-semibold text-[#0F2342] hover:text-[#B48A3E] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Inspect Another Photo</span>
            </button>
            <div className="flex items-center gap-4">
              <Link to="/map" className="text-[#0F2342] hover:text-[#B48A3E] font-semibold inline-flex items-center gap-1 hover:underline">
                <MapPin className="w-3.5 h-3.5" />
                <span>Locate on Map</span>
              </Link>
              <Link to="/ledger" className="text-[#0F2342] hover:text-[#B48A3E] font-semibold hover:underline">
                Review Ledger →
              </Link>
            </div>
          </div>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
