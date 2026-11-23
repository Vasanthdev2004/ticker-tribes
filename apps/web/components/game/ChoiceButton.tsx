"use client";

import { cn } from "@/lib/utils";

interface ChoiceButtonProps {
  username: string;
  isSelected: boolean;
  isCorrect: boolean | null;
  isRevealed: boolean;
  disabled: boolean;
  onClick: () => void;
}

export function ChoiceButton({
  username,
  isSelected,
  isCorrect,
  isRevealed,
  disabled,
  onClick,
}: ChoiceButtonProps) {
  let bgClass = "bg-base-gray hover:bg-gray-700 border-gray-700";

  if (isRevealed) {
    if (isCorrect) {
      bgClass = "bg-green-900/50 border-green-500";
    } else if (isSelected && !isCorrect) {
      bgClass = "bg-red-900/50 border-red-500";
    } else {
      bgClass = "bg-base-gray border-gray-800 opacity-50";
    }
  } else if (isSelected) {
    bgClass = "bg-base-blue/20 border-base-blue";
  }

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex items-center gap-3 px-4 py-4 rounded-xl border transition-all",
        bgClass,
        disabled && "cursor-default",
        !disabled && "active:scale-95"
      )}
    >
      <div className="w-10 h-10 rounded-full bg-gray-600 flex items-center justify-center text-sm font-bold">
        {username.charAt(0).toUpperCase()}
      </div>
      <span className="font-medium text-white">@{username}</span>
      {isRevealed && isCorrect && (
        <span className="ml-auto text-green-400 text-xl">✓</span>
      )}
      {isRevealed && isSelected && !isCorrect && (
        <span className="ml-auto text-red-400 text-xl">✗</span>
      )}
    </button>
  );
}
