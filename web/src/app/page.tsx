/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useState } from "react";
import {
  generateHypertrophyPlan,
  type EquipmentOption,
  type FocusArea,
  type PlanInput,
} from "@/lib/exercises";
import {
  formatMacroLine,
  getCalorieInsight,
  type CalorieInsight,
} from "@/lib/nutrition";

type MobileNetClassifier =
  | {
      classify: (
        img: HTMLImageElement | HTMLCanvasElement | ImageData,
      ) => Promise<{ className: string; probability: number }[]>;
    }
  | null;

const EXPERIENCE_OPTIONS: {
  value: PlanInput["experience"];
  label: string;
}[] = [
  { value: "beginner", label: "Beginner · Building foundations" },
  { value: "intermediate", label: "Intermediate · Progressive overload" },
  { value: "advanced", label: "Advanced · High volume & intensity" },
];

const EQUIPMENT_OPTIONS: { value: EquipmentOption; label: string }[] = [
  { value: "bodyweight", label: "Bodyweight" },
  { value: "dumbbells", label: "Dumbbells" },
  { value: "barbell", label: "Barbell" },
  { value: "cables", label: "Cable Machine/Bands" },
  { value: "machines", label: "Gym Machines" },
  { value: "kettlebell", label: "Kettlebell" },
  { value: "bands", label: "Resistance Bands" },
];

const FOCUS_CHOICES: { value: FocusArea; label: string }[] = [
  { value: "push", label: "Push · Chest & Shoulders" },
  { value: "pull", label: "Pull · Back & Rear Delts" },
  { value: "legs", label: "Legs · Quads & Hamstrings" },
  { value: "glutes", label: "Glutes · Posterior chain" },
  { value: "arms", label: "Arms · Biceps & Triceps" },
  { value: "core", label: "Core · Anti-rotation" },
  { value: "conditioning", label: "Conditioning · Engine work" },
];

const SESSION_OPTIONS: { value: PlanInput["sessionLength"]; label: string }[] =
  [
    { value: "45", label: "45 min · Fast tempo" },
    { value: "60", label: "60 min · Balanced" },
    { value: "75", label: "75 min · Extended volume" },
  ];

const FOCUS_TIPS: Record<FocusArea, string> = {
  push: "Lead with heavy presses, then add incline or fly variations for stretch-mediated growth.",
  pull: "Think elbows to hips; pause each rep to engrain back activation.",
  legs: "Alternate quad-dominant and posterior-chain work; finish with unilateral stability.",
  lower: "Prioritize hip hinge + squat pairings and finish with glute burnouts.",
  upper: "Balance pushing and pulling volume to keep shoulders healthy.",
  full: "Keep transitions tight; contrast strength sets with explosive work.",
  core: "Train anti-extension, anti-rotation, and carries in the same session.",
  conditioning:
    "Use mixed-modality intervals to drive VO₂ and muscular endurance.",
  arms: "Superset triceps and biceps; chase the pump with short rest.",
  glutes:
    "Combine heavy hip hinge, thrust, and abduction patterns for full development.",
};

interface ClassificationResult {
  predictions: { className: string; probability: number }[];
  insight: CalorieInsight | null;
  primaryLabel: string;
}

function useWeeklyPlan(input: PlanInput) {
  return useMemo(() => generateHypertrophyPlan(input), [input]);
}

export default function Home() {
  const [planInput, setPlanInput] = useState<PlanInput>({
    daysPerWeek: 5,
    experience: "intermediate",
    focusAreas: ["push", "pull", "legs", "glutes"],
    availableEquipment: [
      "bodyweight",
      "dumbbells",
      "barbell",
      "cables",
      "machines",
    ],
    sessionLength: "60",
  });

  const plan = useWeeklyPlan(planInput);

  const todayIndex = useMemo(() => {
    const dayOfWeek = new Date().getDay(); // 0 (Sun) - 6 (Sat)
    return plan.days.length ? dayOfWeek % plan.days.length : 0;
  }, [plan.days.length]);

  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(todayIndex);

  useEffect(() => {
    setSelectedDayIndex(todayIndex);
  }, [todayIndex]);

  const [model, setModel] = useState<MobileNetClassifier>(null);
  const [modelLoading, setModelLoading] = useState(true);
  const [modelError, setModelError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadModel() {
      try {
        setModelLoading(true);
        const tf = await import("@tensorflow/tfjs");
        await import("@tensorflow/tfjs-backend-webgl");
        await tf.setBackend("webgl");
        await tf.ready();
        const mobilenet = await import("@tensorflow-models/mobilenet");
        if (!cancelled) {
          const loadedModel = await mobilenet.load({ version: 2, alpha: 1.0 });
          setModel(loadedModel);
        }
      } catch (error) {
        if (!cancelled) {
          setModelError(
            "Unable to load nutrition model. Try refreshing the page.",
          );
        }
        console.error(error);
      } finally {
        if (!cancelled) {
          setModelLoading(false);
        }
      }
    }

    loadModel();
    return () => {
      cancelled = true;
    };
  }, []);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [classification, setClassification] =
    useState<ClassificationResult | null>(null);
  const [nutritionLoading, setNutritionLoading] = useState(false);
  const [nutritionError, setNutritionError] = useState<string | null>(null);
  const [portionMultiplier, setPortionMultiplier] = useState(1);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const selectedDay = plan.days[selectedDayIndex] ?? plan.days[0];

  const handleEquipmentToggle = (value: EquipmentOption) => {
    setPlanInput((prev) => {
      const set = new Set(prev.availableEquipment);
      if (set.has(value)) {
        set.delete(value);
      } else {
        set.add(value);
      }
      const updated = Array.from(set);
      return {
        ...prev,
        availableEquipment: updated.length
          ? (updated as EquipmentOption[])
          : ["bodyweight"],
      };
    });
  };

  const handleFocusToggle = (value: FocusArea) => {
    setPlanInput((prev) => {
      const current = new Set(prev.focusAreas);
      if (current.has(value)) {
        current.delete(value);
      } else {
        current.add(value);
      }
      const next = Array.from(current);
      return {
        ...prev,
        focusAreas: next.length ? (next as FocusArea[]) : prev.focusAreas,
      };
    });
  };

  const classifyFoodPhoto = async (file: File) => {
    if (!model) {
      setNutritionError("Model is still loading. Try again in a moment.");
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setNutritionLoading(true);
    setNutritionError(null);

    try {
      const predictionResults = await new Promise<
        { className: string; probability: number }[]
      >((resolve, reject) => {
        const image = new Image();
        image.src = objectUrl;
        image.crossOrigin = "anonymous";
        image.onload = async () => {
          try {
            const preds = await model.classify(image);
            resolve(preds);
          } catch (err) {
            reject(err);
          }
        };
        image.onerror = () => {
          reject(new Error("Could not read image file."));
        };
      });

      const topResult = predictionResults[0];
      const label =
        topResult?.className?.split(",")[0]?.toLowerCase().trim() ?? "food item";
      const insight = getCalorieInsight(label);
      setClassification({
        predictions: predictionResults.slice(0, 3),
        insight,
        primaryLabel: label,
      });
      setPortionMultiplier(1);
      if (!insight) {
        setNutritionError(
          "I couldn't match that food to the database. Consider entering calories manually.",
        );
      }
    } catch (error) {
      console.error(error);
      setNutritionError("We couldn't analyze that photo. Try a clearer image.");
      setClassification(null);
      setPreviewUrl(null);
    } finally {
      setNutritionLoading(false);
    }
  };

  const handlePhotoUpload: React.ChangeEventHandler<HTMLInputElement> = (
    event,
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    classifyFoodPhoto(file).catch((error) => {
      console.error(error);
    });
  };

  const adjustedCalories =
    classification?.insight?.calories != null
      ? Math.round(classification.insight.calories * portionMultiplier)
      : null;

  const adjustedMacros =
    classification?.insight != null
      ? {
          protein:
            classification.insight.protein != null
              ? Math.round(classification.insight.protein * portionMultiplier)
              : null,
          carbs:
            classification.insight.carbs != null
              ? Math.round(classification.insight.carbs * portionMultiplier)
              : null,
          fats:
            classification.insight.fats != null
              ? Math.round(classification.insight.fats * portionMultiplier)
              : null,
        }
      : null;

  const macroLine =
    classification?.insight != null
      ? formatMacroLine({
          ...classification.insight,
          calories: adjustedCalories ?? classification.insight.calories,
          protein: adjustedMacros?.protein ?? undefined,
          carbs: adjustedMacros?.carbs ?? undefined,
          fats: adjustedMacros?.fats ?? undefined,
        })
      : "";

  return (
    <div className="min-h-screen bg-slate-950 pb-24 text-slate-100">
      <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 rounded-3xl border border-white/10 bg-gradient-to-tr from-slate-900 via-slate-900 to-slate-800 px-6 py-10 shadow-xl shadow-slate-900/40 sm:px-10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-[0.35em] text-slate-400">
                Muscle-Building Coach
              </p>
              <h1 className="mt-2 text-3xl font-semibold text-white sm:text-4xl">
                Daily Hypertrophy Agent
              </h1>
            </div>
            <div className="flex items-center gap-3 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-200">
              <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              Ready for today&apos;s training
            </div>
          </div>
          <p className="max-w-2xl text-sm text-slate-300 sm:text-base">
            Smart programming plus nutrition tracking. Dial in your weekly
            lifting split, get exercise-by-exercise cues, and estimate meal
            calories from photos to stay on target.
          </p>
        </header>

        <main className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1.05fr)]">
          <section className="flex flex-col gap-8">
            <div className="rounded-3xl border border-white/10 bg-slate-900/60 p-6 shadow-lg shadow-slate-950/40 sm:p-8">
              <h2 className="text-lg font-semibold text-white sm:text-xl">
                Training preferences
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                Fine-tune how the agent builds your weekly microcycle.
              </p>
              <div className="mt-6 grid gap-6 md:grid-cols-2">
                <label className="flex flex-col gap-2">
                  <span className="text-sm font-medium text-slate-200">
                    Training days per week
                  </span>
                  <input
                    aria-label="Training days per week"
                    type="range"
                    min={2}
                    max={6}
                    step={1}
                    value={planInput.daysPerWeek}
                    onChange={(event) =>
                      setPlanInput((prev) => ({
                        ...prev,
                        daysPerWeek: Number(event.target.value),
                      }))
                    }
                  />
                  <span className="text-xs text-slate-400">
                    {planInput.daysPerWeek} sessions / week
                  </span>
                </label>

                <label className="flex flex-col gap-2">
                  <span className="text-sm font-medium text-slate-200">
                    Experience level
                  </span>
                  <select
                    className="rounded-xl border border-white/10 bg-slate-900/80 px-4 py-2 text-sm text-slate-100 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/40"
                    value={planInput.experience}
                    onChange={(event) =>
                      setPlanInput((prev) => ({
                        ...prev,
                        experience: event.target.value as PlanInput["experience"],
                      }))
                    }
                  >
                    {EXPERIENCE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="md:col-span-2">
                  <span className="text-sm font-medium text-slate-200">
                    Available equipment
                  </span>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {EQUIPMENT_OPTIONS.map((option) => {
                      const isSelected = planInput.availableEquipment.includes(
                        option.value,
                      );
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => handleEquipmentToggle(option.value)}
                          className={`rounded-full border px-4 py-2 text-xs font-medium transition ${
                            isSelected
                              ? "border-emerald-400/80 bg-emerald-400/10 text-emerald-200 shadow-lg shadow-emerald-500/20"
                              : "border-white/10 bg-white/5 text-slate-300 hover:border-emerald-400/50 hover:text-emerald-100"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <span className="text-sm font-medium text-slate-200">
                    Emphasis areas (cycle through weekly)
                  </span>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {FOCUS_CHOICES.map((focus) => {
                      const isActive = planInput.focusAreas.includes(focus.value);
                      return (
                        <button
                          key={focus.value}
                          type="button"
                          onClick={() => handleFocusToggle(focus.value)}
                          className={`rounded-xl border px-4 py-2 text-xs transition ${
                            isActive
                              ? "border-sky-400/80 bg-sky-400/10 text-sky-200 shadow shadow-sky-500/20"
                              : "border-white/10 bg-white/5 text-slate-300 hover:border-sky-400/50 hover:text-sky-100"
                          }`}
                        >
                          {focus.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="md:col-span-2">
                  <span className="text-sm font-medium text-slate-200">
                    Session length target
                  </span>
                  <div className="mt-3 flex flex-wrap gap-3">
                    {SESSION_OPTIONS.map((option) => {
                      const active = planInput.sessionLength === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() =>
                            setPlanInput((prev) => ({
                              ...prev,
                              sessionLength: option.value,
                            }))
                          }
                          className={`rounded-2xl border px-4 py-2 text-xs font-medium transition ${
                            active
                              ? "border-purple-400/70 bg-purple-400/15 text-purple-200 shadow shadow-purple-500/20"
                              : "border-white/10 bg-white/5 text-slate-300 hover:border-purple-400/40 hover:text-purple-100"
                          }`}
                        >
                          {option.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-6 shadow-lg shadow-slate-950/40 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-white sm:text-xl">
                    Weekly training blueprint
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    {plan.headline} · {plan.microCycleFocus}
                  </p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
                  {planInput.daysPerWeek} day split
                </span>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                {plan.days.map((day, index) => {
                  const isSelected = index === selectedDayIndex;
                  const isToday = index === todayIndex;
                  return (
                    <button
                      key={day.label}
                      type="button"
                      onClick={() => setSelectedDayIndex(index)}
                      className={`flex flex-col items-start gap-1 rounded-2xl border px-4 py-3 text-left text-xs transition sm:min-w-[150px] ${
                        isSelected
                          ? "border-emerald-400/80 bg-emerald-400/10 text-emerald-200 shadow shadow-emerald-500/30"
                          : "border-white/10 bg-white/5 text-slate-200 hover:border-emerald-400/50 hover:text-emerald-100"
                      }`}
                    >
                      <span className="text-[11px] uppercase tracking-wide text-slate-300">
                        {day.label}
                      </span>
                      <span className="text-sm font-medium capitalize">
                        {day.focus}
                      </span>
                      {isToday && (
                        <span className="rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[10px] uppercase text-white">
                          Today
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="mt-8 grid gap-6">
                <div className="rounded-2xl border border-white/5 bg-slate-950/40 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-white">
                        {selectedDay.label} · {selectedDay.focus.toUpperCase()}
                      </h3>
                      <p className="mt-1 max-w-xl text-sm text-slate-300">
                        {selectedDay.summary}
                      </p>
                    </div>
                    <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] uppercase text-slate-300">
                      Tip:{" "}
                      {FOCUS_TIPS[selectedDay.focus] ??
                        "Execute with intent and precise form."}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-col gap-3 text-sm text-slate-300">
                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                        Warm-up flow
                      </h4>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {selectedDay.warmup.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>

                    {selectedDay.blocks.map((block) => (
                      <div
                        key={block.title}
                        className="rounded-xl border border-white/5 bg-white/5 p-4"
                      >
                        <div className="flex flex-col gap-1 text-slate-200">
                          <h5 className="text-sm font-semibold">{block.title}</h5>
                          <p className="text-xs text-slate-400">
                            {block.description}
                          </p>
                        </div>
                        <ul className="mt-3 space-y-3 text-sm text-slate-200">
                          {block.exercises.map((exercise) => (
                            <li key={exercise.name}>
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-medium text-white">
                                  {exercise.name}
                                </span>
                                <span className="text-xs uppercase tracking-wide text-emerald-300/90">
                                  {exercise.sets}
                                  {exercise.tempo ? ` · ${exercise.tempo}` : ""}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-slate-300">
                                {exercise.instructions}
                              </p>
                              <p className="text-xs italic text-slate-400">
                                {exercise.coachingCue}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}

                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                        Finisher
                      </h4>
                      <p className="mt-1 text-sm">{selectedDay.finisher}</p>
                    </div>

                    <div>
                      <h4 className="text-xs font-semibold uppercase tracking-widest text-slate-400">
                        Recovery priorities
                      </h4>
                      <ul className="mt-2 list-disc space-y-1 pl-5">
                        {selectedDay.recovery.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <aside className="flex flex-col gap-8">
            <div className="rounded-3xl border border-white/10 bg-slate-900/60 p-6 shadow-xl shadow-slate-950/50 sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-white sm:text-xl">
                    Meal photo calorie check
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Upload a food photo to estimate calories and macros using
                    vision + heuristics.
                  </p>
                </div>
                <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] uppercase text-slate-300">
                  Vision AI
                </span>
              </div>

              <label className="mt-5 flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/15 bg-white/5 px-6 py-8 text-center transition hover:border-emerald-400/50 hover:bg-emerald-400/5">
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/10 text-emerald-300">
                  📸
                </div>
                <div className="text-sm text-slate-300">
                  Drop a meal photo or tap to upload
                  <div className="text-xs text-slate-500">
                    JPG or PNG · Good lighting improves accuracy
                  </div>
                </div>
              </label>

              {previewUrl && (
                <div className="mt-5 overflow-hidden rounded-2xl border border-white/10 bg-black/30">
                  <img
                    alt="Uploaded meal preview"
                    src={previewUrl}
                    className="h-56 w-full object-cover"
                  />
                </div>
              )}

              <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm text-slate-200">
                {modelLoading && (
                  <div className="flex items-center gap-3">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    Loading nutrition model…
                  </div>
                )}
                {!modelLoading && modelError && (
                  <p className="text-rose-300">{modelError}</p>
                )}
                {!modelLoading && !modelError && !classification && !nutritionLoading && (
                  <p className="text-slate-400">
                    Once analyzed, you&apos;ll see the top food guess, calories,
                    and macro estimate.
                  </p>
                )}
                {nutritionLoading && (
                  <p className="text-slate-200">
                    Crunching the numbers… hang tight while I evaluate that meal.
                  </p>
                )}
                {classification && (
                  <div className="flex flex-col gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        Detected:{" "}
                        <span className="capitalize">
                          {classification.primaryLabel}
                        </span>
                      </h3>
                      <p className="text-xs text-slate-400">
                        Confidence:{" "}
                        {Math.round(
                          (classification.predictions[0]?.probability ?? 0) *
                            100,
                        )}
                        %
                      </p>
                    </div>
                    {classification.insight ? (
                      <div className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-4 text-slate-100">
                        <div className="flex flex-wrap items-baseline justify-between gap-3">
                          <div>
                            <p className="text-xs uppercase tracking-widest text-emerald-200/80">
                              Estimated calories
                            </p>
                            <p className="text-2xl font-semibold text-white">
                              {adjustedCalories} kcal
                            </p>
                          </div>
                          <div className="text-xs text-emerald-100">
                            Base: {classification.insight.calories} kcal ·{" "}
                            {classification.insight.portion}
                          </div>
                        </div>
                        <div className="mt-4">
                          <label className="flex flex-col gap-2 text-xs text-emerald-100">
                            Portion multiplier ({portionMultiplier.toFixed(1)}×)
                            <input
                              aria-label="Portion size multiplier"
                              type="range"
                              min={0.5}
                              max={2}
                              step={0.1}
                              value={portionMultiplier}
                              onChange={(event) =>
                                setPortionMultiplier(Number(event.target.value))
                              }
                            />
                          </label>
                        </div>
                        {macroLine && (
                          <div className="mt-3 text-xs text-emerald-100">
                            Macros: {macroLine}
                          </div>
                        )}
                        {classification.insight.notes && (
                          <p className="mt-2 text-xs text-emerald-100/80">
                            Insight: {classification.insight.notes}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-slate-300">
                        <p>
                          I couldn&apos;t find exact calorie data for this food.
                          Use the prediction as a hint and log manually if
                          needed.
                        </p>
                      </div>
                    )}

                    <div>
                      <h4 className="text-xs uppercase tracking-widest text-slate-400">
                        Other possibilities
                      </h4>
                      <ul className="mt-2 space-y-1 text-xs text-slate-300">
                        {classification.predictions.slice(1).map((prediction) => (
                          <li key={prediction.className}>
                            {prediction.className.split(",")[0]} ·{" "}
                            {Math.round(prediction.probability * 100)}%
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
                {nutritionError && (
                  <p className="text-rose-300">{nutritionError}</p>
                )}
              </div>

              <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-4 text-xs text-slate-300">
                <h3 className="text-sm font-semibold text-white">Logging tip</h3>
                <p className="mt-1">
                  Pair the calorie estimate with a nutrition tracker
                  (MyFitnessPal, MacroFactor, or a spreadsheet). Snap every meal
                  for the next 30 days to tighten portion awareness.
                </p>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-gradient-to-tr from-emerald-500/15 via-emerald-400/10 to-sky-400/10 p-6 text-sm text-emerald-50 shadow-xl shadow-emerald-900/40 sm:p-8">
              <h2 className="text-lg font-semibold text-white">
                Daily execution checklist
              </h2>
              <ul className="mt-4 list-disc space-y-2 pl-5 text-emerald-100">
                <li>Track total protein ≥ 0.8 g per lb of bodyweight.</li>
                <li>Log lifts and add 1 rep or 2.5 kg each week where possible.</li>
                <li>Keep hydration ≥ 3 L water + electrolytes on training days.</li>
                <li>Sleep 7.5+ hours; aim for consistent bedtime within 30 minutes.</li>
                <li>End sessions with 5 min breathwork to shift into recovery mode.</li>
              </ul>
            </div>
          </aside>
        </main>
      </div>
    </div>
  );
}
