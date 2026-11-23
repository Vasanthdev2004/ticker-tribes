"use client";

import { ChoiceButton } from "./ChoiceButton";

interface Option {
  fid: number;
  username: string;
}

interface RoundCardProps {
  castText: string;
  options: Option[];
  questionIndex: number;
  totalQuestions: number;
  selectedFid: number | null;
  isRevealed: boolean;
  correctFid: number | null;
  onSelect: (fid: number) => void;
}

export function RoundCard({
  castText,
  options,
  questionIndex,
  totalQuestions,
  selectedFid,
  isRevealed,
  correctFid,
  onSelect,
}: RoundCardProps) {
  return (
    <div className="max-w-lg mx-auto space-y-6">
      <div className="text-center">
        <span className="text-sm text-gray-500">
          {questionIndex + 1} / {totalQuestions}
        </span>
      </div>

      <div className="bg-base-gray rounded-xl p-6 border border-gray-800">
        <p className="text-lg leading-relaxed text-gray-200">"{castText}"</p>
      </div>

      <p className="text-center text-sm text-gray-400 font-medium">
        Who said this?
      </p>

      <div className="grid grid-cols-2 gap-3">
        {options.map((option) => (
          <ChoiceButton
            key={option.fid}
            username={option.username}
            isSelected={selectedFid === option.fid}
            isCorrect={isRevealed ? option.fid === correctFid : null}
            isRevealed={isRevealed}
            disabled={isRevealed}
            onClick={() => onSelect(option.fid)}
          />
        ))}
      </div>
    </div>
  );
}
