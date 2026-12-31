import type { AssignmentCategory } from "@/services/api"

const romanStandards = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"]

function standardNumber(className: string): number | undefined {
  const label = className.toUpperCase().replace(/[.\s]/g, "").replace(/^(CLASS|GRADE|STANDARD|STD)/, "")
  if (label === "NURSERY") return -2
  if (label === "LKG" || label === "LOWERKG" || label === "LOWERKINDERGARTEN") return -1
  if (label === "UKG" || label === "UPPERKG" || label === "UPPERKINDERGARTEN") return 0
  const roman = romanStandards.indexOf(label)
  if (roman >= 0) return roman + 1
  return /^(?:[1-9]|1[0-2])$/.test(label) ? Number(label) : undefined
}

export function categoriesForClass(categories: AssignmentCategory[], className?: string): AssignmentCategory[] {
  if (className === undefined) return categories
  const standard = standardNumber(className)
  if (standard === undefined) return categories.filter((category) => !category.standards)

  // The API's category standards mirror the PDF's master register on pages 3–4.
  return categories.filter(({ standards }) => {
    if (!standards) return true
    const [start, end = start] = standards.split(/[-–—]/)
    const from = standardNumber(start)
    const through = standardNumber(end)
    return from !== undefined && through !== undefined && from <= standard && standard <= through
  })
}
