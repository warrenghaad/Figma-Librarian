/**
 * FI-15: validation as plain functions returning errors and warnings.
 */
import { AXIS_IDS, type AxisCoords, type Manifest } from "@workspace/wireframe-librarian";
import type { ComponentMapping, ValidationResult } from "./types";

export const AXIS_MIN = 0;
export const AXIS_MAX = 4;

function result(errors: string[], warnings: string[]): ValidationResult {
  return { valid: errors.length === 0, errors, warnings };
}

/** Errors for any axis that is not an integer in AXIS_MIN..AXIS_MAX, or that exceeds its ceiling. */
export function checkAxes(label: string, axes: AxisCoords, maxAxes: AxisCoords): string[] {
  const errors: string[] = [];
  for (const axis of AXIS_IDS) {
    for (const [kind, value] of [
      ["axis", axes[axis]],
      ["max axis", maxAxes[axis]],
    ] as const) {
      if (!Number.isInteger(value) || value < AXIS_MIN || value > AXIS_MAX) {
        errors.push(`${label}: ${kind} ${axis} must be an integer ${AXIS_MIN}-${AXIS_MAX}, got ${value}`);
      }
    }
    if (axes[axis] > maxAxes[axis]) {
      errors.push(`${label}: ${axis}=${axes[axis]} exceeds its max ${maxAxes[axis]}`);
    }
  }
  return errors;
}

export function findDuplicates(ids: string[]): string[] {
  const seen = new Set<string>();
  const dupes = new Set<string>();
  for (const id of ids) (seen.has(id) ? dupes : seen).add(id);
  return [...dupes];
}

export function validateMappings(mappings: ComponentMapping[]): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const id of findDuplicates(mappings.map((m) => m.manifestComponentId))) {
    errors.push(`Duplicate component id: ${id}`);
  }
  for (const m of mappings) {
    errors.push(...checkAxes(`Component "${m.figmaName}"`, m.axes, m.maxAxes));
    if (!m.matched.family) warnings.push(`Component "${m.figmaName}": no family rule matched, used default`);
  }
  return result(errors, warnings);
}

export function validateManifest(manifest: Manifest): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!manifest.name.trim()) errors.push("Manifest name is empty");
  if (manifest.components.length === 0) errors.push("Manifest has no components");
  for (const id of findDuplicates(manifest.components.map((c) => c.id))) {
    errors.push(`Duplicate component id in manifest: ${id}`);
  }
  for (const c of manifest.components) errors.push(...checkAxes(`Component ${c.id}`, c.axes, c.maxAxes));

  const ids = new Set(manifest.components.map((c) => c.id));
  for (const composition of manifest.compositions ?? []) {
    for (const slot of composition.slots) {
      if (!ids.has(slot.componentId)) {
        errors.push(`Composition ${composition.id} references missing component: ${slot.componentId}`);
      }
    }
  }
  if (manifest.tokens.palette.length === 0) warnings.push("No solid fill colours found; palette is empty");
  if (manifest.tokens.sizeScale.widths.length === 0) warnings.push("No component widths found; size scale is empty");
  return result(errors, warnings);
}

export function mergeValidation(...results: ValidationResult[]): ValidationResult {
  return result(
    results.flatMap((r) => r.errors),
    results.flatMap((r) => r.warnings),
  );
}
