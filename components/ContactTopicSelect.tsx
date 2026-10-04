"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import styles from "./ContactTopicSelect.module.css";

export const CONTACT_TOPICS = ["Support", "Bug report", "Feature request", "Privacy request", "Business inquiry"] as const;
export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export function ContactTopicSelect({ value, onChange }: {
  value: ContactTopic;
  onChange: (value: ContactTopic) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() => CONTACT_TOPICS.indexOf(value));

  useEffect(() => {
    if (!isOpen) return;
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [isOpen]);

  function focusOption(index: number) {
    setActiveIndex(index);
    optionRefs.current[index]?.focus();
  }

  function openMenu(index = CONTACT_TOPICS.indexOf(value)) {
    setActiveIndex(index);
    setIsOpen(true);
    requestAnimationFrame(() => optionRefs.current[index]?.focus());
  }

  function closeMenu() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function selectTopic(topic: ContactTopic) {
    onChange(topic);
    closeMenu();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
      return;
    }
    if (event.key === "Tab") {
      closeMenu();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectTopic(CONTACT_TOPICS[activeIndex]);
      return;
    }
    const nextIndex = event.key === "ArrowDown"
      ? (activeIndex + 1) % CONTACT_TOPICS.length
      : event.key === "ArrowUp"
        ? (activeIndex - 1 + CONTACT_TOPICS.length) % CONTACT_TOPICS.length
        : event.key === "Home" ? 0
          : event.key === "End" ? CONTACT_TOPICS.length - 1 : null;
    if (nextIndex !== null) {
      event.preventDefault();
      focusOption(nextIndex);
      return;
    }
    if (event.key.length === 1 && /[a-z]/i.test(event.key)) {
      const query = event.key.toLowerCase();
      for (let offset = 1; offset <= CONTACT_TOPICS.length; offset++) {
        const index = (activeIndex + offset) % CONTACT_TOPICS.length;
        if (CONTACT_TOPICS[index].toLowerCase().startsWith(query)) {
          event.preventDefault();
          focusOption(index);
          break;
        }
      }
    }
  }

  return (
    <div ref={rootRef} className={styles.root} onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false);
    }}>
      <label id="contact-topic-label" htmlFor="contact-topic">What can we help with?</label>
      <input type="hidden" name="topic" value={value} />
      <button
        ref={triggerRef}
        id="contact-topic"
        type="button"
        className={styles.trigger}
        aria-labelledby="contact-topic-label contact-topic-value"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? "contact-topic-options" : undefined}
        onClick={() => isOpen ? closeMenu() : openMenu()}
        onKeyDown={(event) => {
          if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
            event.preventDefault();
            openMenu(event.key === "Home" ? 0 : event.key === "End" ? CONTACT_TOPICS.length - 1 : CONTACT_TOPICS.indexOf(value));
          }
        }}
      >
        <span id="contact-topic-value">{value}</span>
        <ChevronDown size={18} className={styles.chevron} data-open={isOpen} aria-hidden="true" />
      </button>
      {isOpen ? (
        <ul id="contact-topic-options" role="listbox" aria-labelledby="contact-topic-label" className={styles.menu} onKeyDown={handleKeyDown}>
          {CONTACT_TOPICS.map((topic, index) => (
            <li
              key={topic}
              ref={(element) => { optionRefs.current[index] = element; }}
              role="option"
              aria-selected={topic === value}
              tabIndex={index === activeIndex ? 0 : -1}
              className={styles.option}
              onFocus={() => setActiveIndex(index)}
              onClick={() => selectTopic(topic)}
            >
              <span>{topic}</span>
              {topic === value ? <Check size={16} strokeWidth={2.25} aria-hidden="true" /> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
