/** Sections that plugins add to the Settings page, so that the page doesn't know them. */
import type { ComponentType } from 'react';
import type { Feature } from '../model/operations';

interface SettingsSection {
  Section: ComponentType;
  /** Shown only where this is offered. */
  needs: Feature;
  /** The lowest comes first. */
  order: number;
}

const sections: SettingsSection[] = [];

/** Call it when the plugin is imported. The same component is added once. */
export function registerSettingsSection(Section: ComponentType, needs: Feature, order: number): void {
  if (!sections.some((one) => one.Section === Section)) sections.push({ Section, needs, order });
  sections.sort((a, b) => a.order - b.order);
}

export const getSettingsSections = (): readonly SettingsSection[] => sections;
