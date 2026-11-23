"use client";

import { useState, useCallback, useRef } from "react";

interface Question {
  index: number;
  castText: string;
  options: { fid: number; username: string }[];
}

interface RoundState {
  roundId: string | null;
  dayId: number | null;
  roundType: "follow" | "channel" | null;
  questions: Question[];
  currentIndex: number;
  score: number;
  streak: number;
  answers: {
    [questionIndex: number]: { fid: number; timeMs: number };
  };
  isLoading: boolean;
  isComplete: boolean;
  results: any[] | null;
  error: string | null;
}

export function useRound() {
  const [state, setState] = useState<RoundState>({
    roundId: null,
    dayId: null,
    roundType: null,
    questions: [],
    currentIndex: 0,
    score: 0,
    streak: 0,
    answers: {},
    isLoading: false,
    isComplete: false,
    results: null,
    error: null,
  });

  const questionStartTime = useRef<number>(Date.now());

  const generateRound = useCallback(async () => {
    setState((prev) => ({ ...prev, isLoading: true, error: null }));

    try {
      const res = await fetch("/api/round/generate");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to generate round");
      }

      setState((prev) => ({
        ...prev,
        roundId: data.roundId,
        dayId: data.dayId,
        roundType: data.roundType ?? "follow",
        questions: data.questions,
        currentIndex: 0,
        score: 0,
        streak: 0,
        answers: {},
        isLoading: false,
        isComplete: false,
        results: null,
      }));

      questionStartTime.current = Date.now();
    } catch (error: any) {
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: error.message,
      }));
    }
  }, []);

  const submitAnswer = useCallback(
    (fid: number) => {
      const timeMs = Date.now() - questionStartTime.current;

      setState((prev) => {
        const newAnswers = {
          ...prev.answers,
          [prev.currentIndex]: { fid, timeMs },
        };

        return {
          ...prev,
          answers: newAnswers,
        };
      });
    },
    []
  );

  const nextQuestion = useCallback(() => {
    setState((prev) => {
      const isLast = prev.currentIndex >= prev.questions.length - 1;
      if (isLast) {
        return { ...prev };
      }
      questionStartTime.current = Date.now();
      return {
        ...prev,
        currentIndex: prev.currentIndex + 1,
      };
    });
  }, []);

  const submitRound = useCallback(async () => {
    if (!state.roundId) return;

    setState((prev) => ({ ...prev, isLoading: true }));

    try {
      const res = await fetch("/api/round/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roundId: state.roundId,
          answers: Object.entries(state.answers).map(
            ([questionIndex, answer]) => ({
              questionIndex: parseInt(questionIndex),
              selectedFid: answer.fid,
              responseTimeMs: answer.timeMs,
            })
          ),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to submit round");
      }

      setState((prev) => ({
        ...prev,
        isLoading: false,
        isComplete: true,
        score: data.score,
        streak: data.streak,
        results: data.results,
      }));
    } catch (error: any) {
      setState((prev) => ({
        ...prev,
        isLoading: false,
        error: error.message,
      }));
    }
  }, [state.roundId, state.answers]);

  return {
    ...state,
    generateRound,
    submitAnswer,
    nextQuestion,
    submitRound,
  };
}
