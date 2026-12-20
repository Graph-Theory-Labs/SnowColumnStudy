// The course outline. The short path is lessons 1, 3, 5, 8, 9, 13 and 14.

/** A placeholder: the course gets its own name later. */
export const COURSE_NAME = "Why snow slides";

export interface LessonInfo {
  n: number;
  title: string;
  minutes: number;
  short: boolean; // on the short path
  built: boolean;
}

const L = (n: number, title: string, minutes: number, short = false, built = false): LessonInfo => ({ n, title, minutes, short, built });

/** The final challenge's number in the player and in saved progress (?lesson=final also opens it). 15 is kept free
 * for a later lesson. */
export const FINAL = 20;
export const FINAL_INFO: LessonInfo = { n: FINAL, title: "Three slopes, one forecast", minutes: 10, short: false, built: true };

export const UNITS: { title: string; minutes: number; lessons: LessonInfo[] }[] = [
  { title: "How snow builds up", minutes: 14, lessons: [L(1, "One square meter of snow", 2, true, true), L(2, "A winter, storm by storm", 3, false, true), L(3, "Making a weak layer", 4, true, true), L(4, "Burying it", 3, false, true)] },
  { title: "How a slab breaks", minutes: 18, lessons: [L(5, "Weight on top: a storm slab", 3, true, true), L(6, "Steepness", 3, false, true), L(7, "You are the trigger", 4, false, true), L(8, "Cracks that spread", 6, true, true)] },
  { title: "Wind, sun and warmth", minutes: 12, lessons: [L(9, "The wind moves the snow", 4, true, true), L(10, "Which way a slope faces", 3, false, true), L(11, "Warm-ups and rain", 3, false, true)] },
  { title: "From the snow to the field", minutes: 11, lessons: [L(12, "Avalanche problems", 4, false, true), L(13, "Red flags", 3, true, true), L(14, "Before you go", 2, true, true)] },
];
