import React, { useState } from "react";

export interface GroupAvatarOption {
  id: string;
  label: string;
  url: string;
  ring: string;
  bg: string;
}

// 10 distinct verified HTTP 200 image/svg+xml DiceBear 9.x illustrated character avatars
export const GROUP_AVATARS: GroupAvatarOption[] = [
  {
    id: "adventurer_peach",
    label: "Chef",
    url: "https://api.dicebear.com/9.x/adventurer/svg?seed=Aarav&backgroundColor=ffdfbf",
    ring: "ring-orange-400",
    bg: "bg-orange-100",
  },
  {
    id: "adventurer_rose",
    label: "Spice",
    url: "https://api.dicebear.com/9.x/adventurer/svg?seed=Priya&backgroundColor=ffd5dc",
    ring: "ring-rose-400",
    bg: "bg-rose-100",
  },
  {
    id: "big_smile",
    label: "Foodie",
    url: "https://api.dicebear.com/9.x/big-smile/svg?seed=Rohan&backgroundColor=c0aede",
    ring: "ring-violet-400",
    bg: "bg-violet-100",
  },
  {
    id: "lorelei",
    label: "Sunny",
    url: "https://api.dicebear.com/9.x/lorelei/svg?seed=Meera&backgroundColor=d1d4f9",
    ring: "ring-indigo-400",
    bg: "bg-indigo-100",
  },
  {
    id: "micah",
    label: "Chai",
    url: "https://api.dicebear.com/9.x/micah/svg?seed=Kabir&backgroundColor=b6e3f4",
    ring: "ring-sky-400",
    bg: "bg-sky-100",
  },
  {
    id: "bottts",
    label: "Genie",
    url: "https://api.dicebear.com/9.x/bottts-neutral/svg?seed=Genie&backgroundColor=fde68a",
    ring: "ring-amber-400",
    bg: "bg-amber-100",
  },
  {
    id: "avataaars",
    label: "Cool",
    url: "https://api.dicebear.com/9.x/avataaars/svg?seed=Ananya&backgroundColor=bbf7d0",
    ring: "ring-emerald-400",
    bg: "bg-emerald-100",
  },
  {
    id: "pixel",
    label: "Pixel",
    url: "https://api.dicebear.com/9.x/pixel-art/svg?seed=Vikram&backgroundColor=fed7aa",
    ring: "ring-orange-500",
    bg: "bg-orange-100",
  },
  {
    id: "fun_emoji",
    label: "Yum",
    url: "https://api.dicebear.com/9.x/fun-emoji/svg?seed=Sneha&backgroundColor=fecdd3",
    ring: "ring-pink-400",
    bg: "bg-pink-100",
  },
  {
    id: "thumbs",
    label: "Vibe",
    url: "https://api.dicebear.com/9.x/thumbs/svg?seed=Karan&backgroundColor=a7f3d0",
    ring: "ring-teal-400",
    bg: "bg-teal-100",
  },
];

export function resolveAvatar(
  name: string,
  explicitAvatarId?: string | null,
  fallbackSlot?: number
): GroupAvatarOption {
  if (explicitAvatarId) {
    const exact = GROUP_AVATARS.find((a) => a.id === explicitAvatarId);
    if (exact) return exact;
  }
  if (typeof fallbackSlot === "number" && fallbackSlot >= 0) {
    return GROUP_AVATARS[fallbackSlot % GROUP_AVATARS.length];
  }
  let hash = 0;
  const s = name.trim().toLowerCase();
  for (let i = 0; i < s.length; i++) hash = (hash * 33 + s.charCodeAt(i)) >>> 0;
  return GROUP_AVATARS[hash % GROUP_AVATARS.length];
}

const USER_AVATAR_EVENT = "twiggy:user-avatar-changed";

export function getUserAvatarId(userId: string, fallbackName = "User"): string {
  try {
    const saved = window.localStorage.getItem(`twiggy_user_avatar_${userId}`);
    if (saved && GROUP_AVATARS.some((a) => a.id === saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return resolveAvatar(fallbackName).id;
}

export function setUserAvatarId(userId: string, avatarId: string): void {
  try {
    window.localStorage.setItem(`twiggy_user_avatar_${userId}`, avatarId);
    window.dispatchEvent(new CustomEvent(USER_AVATAR_EVENT, { detail: { userId, avatarId } }));
  } catch {
    // ignore storage errors
  }
}

export function onUserAvatarChange(cb: (detail: { userId: string; avatarId: string }) => void): () => void {
  const handler = (e: Event) => {
    const ce = e as CustomEvent<{ userId: string; avatarId: string }>;
    if (ce.detail) cb(ce.detail);
  };
  window.addEventListener(USER_AVATAR_EVENT, handler);
  return () => window.removeEventListener(USER_AVATAR_EVENT, handler);
}

export const CharacterAvatar: React.FC<{
  avatar: GroupAvatarOption;
  name: string;
  sizeClass?: string;
  className?: string;
}> = ({ avatar, name, sizeClass = "h-7 w-7", className = "" }) => {
  const [failed, setFailed] = useState(false);

  const delayMs = (GROUP_AVATARS.findIndex((a) => a.id === avatar.id) % 5) * 280;

  if (failed) {
    const initial = name.trim()[0]?.toUpperCase() || "?";
    return (
      <span
        style={{ animationDelay: `${delayMs}ms` }}
        className={`avatar-bob flex shrink-0 items-center justify-center rounded-full ${avatar.bg} text-[10px] font-extrabold text-stone-800 ring-2 ${avatar.ring} ${sizeClass} ${className}`}
      >
        {initial}
      </span>
    );
  }

  return (
    <img
      src={avatar.url}
      alt={`${name} avatar (${avatar.label})`}
      loading="lazy"
      onError={() => setFailed(true)}
      style={{ animationDelay: `${delayMs}ms` }}
      className={`avatar-bob shrink-0 rounded-full object-cover ${avatar.bg} ring-2 ${avatar.ring} ${sizeClass} ${className}`}
    />
  );
};
