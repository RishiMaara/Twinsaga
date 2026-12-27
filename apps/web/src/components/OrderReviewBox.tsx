import React, { useState } from "react";
import { CheckCircle2, Pencil, Star } from "lucide-react";
import { playSound } from "../lib/sounds";
import { triggerGenieReaction } from "./GenieMascot";

export interface SavedOrderReview {
  rating: number;
  feedback: string;
  updatedAt: string;
}

const STORAGE_KEY = "twiggy_order_reviews_v1";

function loadAllReviews(): Record<string, SavedOrderReview> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, SavedOrderReview>) : {};
  } catch {
    return {};
  }
}

function saveOrderReview(orderId: string, review: SavedOrderReview): void {
  try {
    const all = loadAllReviews();
    all[orderId] = review;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

const RATING_LABELS: Record<number, string> = {
  1: "Needs love",
  2: "Okayish",
  3: "Good",
  4: "Tasty!",
  5: "Loved it!",
};

export const OrderReviewBox: React.FC<{
  orderId: string;
  restaurantName: string;
  compact?: boolean;
}> = ({ orderId, restaurantName, compact = false }) => {
  const existing = loadAllReviews()[orderId] ?? null;
  const [saved, setSaved] = useState<SavedOrderReview | null>(existing);
  const [editing, setEditing] = useState<boolean>(false);
  const [rating, setRating] = useState<number>(existing?.rating ?? 0);
  const [hover, setHover] = useState<number>(0);
  const [feedback, setFeedback] = useState<string>(existing?.feedback ?? "");

  const displayStars = hover || rating;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (rating < 1) return;
    const entry: SavedOrderReview = {
      rating,
      feedback: feedback.trim().slice(0, 240),
      updatedAt: new Date().toISOString(),
    };
    saveOrderReview(orderId, entry);
    setSaved(entry);
    setEditing(false);
    playSound(rating >= 4 ? "order" : "save");
    triggerGenieReaction(
      rating >= 4
        ? `Thanks for the ${rating}★ review for ${restaurantName}! Chef's heart is smiling!`
        : `Got your ${rating}★ feedback for ${restaurantName} — saved privately to improve!`,
      rating >= 4 ? "celebrate" : "support",
      undefined,
      true
    );
  };

  if (saved && !editing) {
    return (
      <div className={`rounded-xl border border-amber-200/70 bg-amber-50/70 ${compact ? "px-2.5 py-2" : "px-3 py-2.5"}`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span className="flex items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`h-3.5 w-3.5 ${
                    n <= saved.rating ? "fill-amber-400 text-amber-500" : "text-stone-300"
                  }`}
                />
              ))}
            </span>
            <span className="text-[10.5px] font-bold text-stone-700">{saved.rating}/5</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setRating(saved.rating);
              setFeedback(saved.feedback);
              setEditing(true);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-0.5 text-[10px] font-bold text-orange-700 transition hover:bg-orange-100"
          >
            <Pencil className="h-2.5 w-2.5" />
            Edit
          </button>
        </div>
        {saved.feedback && (
          <p className="mt-1 break-words text-[11px] italic text-stone-600">“{saved.feedback}”</p>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className={`rounded-xl border border-stone-200/80 bg-stone-50/80 ${compact ? "p-2.5" : "p-3"} space-y-2`}
    >
      <div className="flex flex-nowrap items-center justify-between gap-2 min-h-[28px]">
        <span className="shrink-0 whitespace-nowrap text-[11px] font-extrabold text-stone-700">
          Rate your food
        </span>
        <div className="flex shrink-0 items-center gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`Rate ${n} star${n === 1 ? "" : "s"}`}
              onMouseEnter={() => setHover(n)}
              onMouseLeave={() => setHover(0)}
              onClick={() => {
                setRating(n);
                playSound("select");
              }}
              className="flex h-6 w-6 items-center justify-center rounded transition-transform duration-150 hover:scale-110 active:scale-95"
            >
              <Star
                className={`h-4 w-4 transition-colors ${
                  n <= displayStars
                    ? "fill-amber-400 text-amber-500 drop-shadow-[0_0_5px_rgba(251,191,36,0.5)]"
                    : "text-stone-300"
                }`}
              />
            </button>
          ))}
          <span className="ml-1.5 inline-block min-w-[60px] text-right text-[10px] font-extrabold leading-none text-amber-700 whitespace-nowrap">
            {displayStars > 0 ? RATING_LABELS[displayStars] : ""}
          </span>
        </div>
      </div>

      {rating > 0 && (
        <div className="flex items-center gap-1.5">
          <input
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Share quick feedback (taste, spice, packing)..."
            maxLength={240}
            className="h-8 min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2.5 text-[11px] outline-none transition focus:border-orange-400"
          />
          <button
            type="submit"
            className="h-8 shrink-0 rounded-lg bg-gradient-to-r from-orange-500 to-amber-500 px-3 text-[11px] font-extrabold text-white shadow-sm transition hover:brightness-105 active:scale-95"
          >
            Save
          </button>
          {editing && (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-8 shrink-0 rounded-lg border border-stone-200 bg-white px-2 text-[10.5px] font-bold text-stone-500 hover:bg-stone-100"
            >
              Cancel
            </button>
          )}
        </div>
      )}
    </form>
  );
};
