"use client";

import type * as React from "react";
import { ChevronLeftIcon, ChevronRightIcon, ChevronsUpDownIcon } from "lucide-react";
import { DayPicker } from "react-day-picker";

function mergeClasses(...parts: Array<string | undefined | false | null>): string {
  return parts.filter(Boolean).join(" ");
}

export function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  components: userComponents,
  mode = "single",
  captionLayout = "dropdown",
  startMonth = new Date(1990, 0),
  endMonth = new Date(2045, 11),
  ...props
}: React.ComponentProps<typeof DayPicker>): React.ReactElement {
  const defaultClassNames = {
    root: "uhas-cal-root",
    months: "uhas-cal-months",
    month: "uhas-cal-month",
    month_caption: "uhas-cal-caption",
    caption_label: "uhas-cal-caption-label",
    dropdowns: "uhas-cal-dropdowns",
    dropdown_root: "uhas-cal-dropdown-root",
    dropdown: "uhas-cal-dropdown",
    nav: "uhas-cal-nav",
    button_previous: "uhas-cal-nav-btn",
    button_next: "uhas-cal-nav-btn",
    month_grid: "uhas-cal-grid",
    weekdays: "uhas-cal-weekdays",
    weekday: "uhas-cal-weekday",
    weeks: "uhas-cal-weeks",
    week: "uhas-cal-week",
    week_number: "uhas-cal-week-number",
    day: "uhas-cal-day",
    day_button: "uhas-cal-day-btn",
    selected: "uhas-cal-selected",
    today: "uhas-cal-today",
    outside: "uhas-cal-outside",
    disabled: "uhas-cal-disabled",
    range_start: "uhas-cal-range-start",
    range_middle: "uhas-cal-range-middle",
    range_end: "uhas-cal-range-end",
    hidden: "uhas-cal-hidden",
  };

  const mergedClassNames = (Object.keys(defaultClassNames) as Array<keyof typeof defaultClassNames>).reduce(
    (acc, key) => {
      const userClass = classNames?.[key as keyof typeof classNames];
      acc[key] = mergeClasses(defaultClassNames[key], userClass);
      return acc;
    },
    { ...defaultClassNames } as Record<string, string>
  );

  const defaultComponents = {
    Chevron: ({
      className: chevronClassName,
      orientation,
      ...chevronProps
    }: {
      className?: string;
      orientation?: "left" | "right" | "up" | "down";
    }): React.ReactElement => {
      if (orientation === "left") {
        return <ChevronLeftIcon size={16} className={chevronClassName} {...chevronProps} aria-hidden="true" />;
      }
      if (orientation === "right") {
        return <ChevronRightIcon size={16} className={chevronClassName} {...chevronProps} aria-hidden="true" />;
      }
      return <ChevronsUpDownIcon size={14} className={chevronClassName} {...chevronProps} aria-hidden="true" />;
    },
  };

  const dayPickerProps = {
    className: mergeClasses("uhas-calendar", className),
    classNames: mergedClassNames,
    components: { ...defaultComponents, ...userComponents },
    "data-slot": "calendar",
    captionLayout,
    startMonth,
    endMonth,
    formatters: {
      formatMonthDropdown: (date: Date) => date.toLocaleString("default", { month: "short" }),
    } as React.ComponentProps<typeof DayPicker>["formatters"],
    mode,
    showOutsideDays,
    ...props,
  };

  return <DayPicker {...(dayPickerProps as React.ComponentProps<typeof DayPicker>)} />;
}
