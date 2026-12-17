import { useState } from "react";

export const units = [
  "tablet",
  "capsule",
  "bottle",
  "box",
  "pack",
  "blister",
  "sachet",
  "tube",
  "vial",
  "ampoule",
  "inhaler",
  "patch",
  "mL",
  "g",
  "piece",
];

type Props = {
  name: string;
  label: string;
  options: readonly string[];
  prompt: string;
  custom: string;
  customLabel?: string;
  required?: boolean;
  multiline?: boolean;
  maxLength?: number;
  initial?: string;
  onChoice?: () => void;
  onValue?: (value: string) => void;
};

// Only one named control submits a value, including in repeated prescription rows.
export function GuidedField({
  name,
  label,
  options,
  prompt,
  custom,
  customLabel,
  required = true,
  multiline = false,
  maxLength = 3000,
  initial = "",
  onValue,
  onChoice,
}: Props) {
  const [choice, choose] = useState(
    initial && !options.includes(initial) ? "Other" : initial,
  );
  const [text, write] = useState(
    initial && !options.includes(initial) ? initial : "",
  );
  const other = choice === "Other";
  const props = {
    name,
    placeholder: custom,
    required: true,
    maxLength,
    value: text,
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
    ) => {
      write(e.target.value);
      onValue?.(e.target.value);
    },
  };
  return (
    <div className="guided-field">
      <label>
        {label}
        <select
          required={required}
          name={other ? undefined : name}
          value={choice}
          onChange={(e) => {
            const next = e.target.value;
            choose(next);
            onChoice?.();
            onValue?.(next === "Other" ? text : next);
          }}
        >
          <option value="" disabled={required}>
            {prompt}
          </option>
          {options.map((option) => (
            <option key={option}>{option}</option>
          ))}
          <option value="Other">Other</option>
        </select>
      </label>
      {other && (
        <label>
          {customLabel || "Custom " + label.toLowerCase()}
          {multiline ? (
            <textarea {...props} />
          ) : (
            <input {...props} pattern=".*\S.*" />
          )}
        </label>
      )}
    </div>
  );
}

export function PaymentFields({
  onValue,
}: {
  onValue?: (value: string) => void;
}) {
  const [method, setMethod] = useState("");
  const [ref, setRef] = useState("");
  const description = (m: string, r: string) =>
    m.trim() ? [m.trim(), r.trim()].filter(Boolean).join(" · ") : "";
  return (
    <>
      <GuidedField
        name="paymentMethod"
        label="Payment method"
        prompt="Select a method"
        options={["Cash", "GCash", "Maya", "Card", "Bank transfer", "Cheque"]}
        custom="Enter payment method"
        maxLength={60}
        onValue={(m) => {
          setMethod(m);
          onValue?.(description(m, ref));
        }}
      />
      <label>
        Reference (optional)
        <input
          placeholder="Transaction ID or receipt number"
          maxLength={57}
          value={ref}
          onChange={(e) => {
            setRef(e.target.value);
            onValue?.(description(method, e.target.value));
          }}
        />
      </label>
      <input
        type="hidden"
        name="description"
        value={description(method, ref)}
      />
    </>
  );
}

export const prompts: Record<string, string> = {
  Mobile: "09XX XXX XXXX",
  Street: "House or unit number and street",
  Barangay: "Barangay name",
  "City / Municipality": "City or municipality name",
  Province: "Province or Metro Manila",
  "Emergency contact": "Name, relationship and phone number",
  Guardian: "Full name and relationship",
  PhilHealth: "PhilHealth identification number",
  HMO: "Provider and membership number",
  "Senior / PWD ID": "ID type and number",
  Email: "name@example.com",
  "Allergies and reactions": "Substance and reaction reported",
  Conditions: "Current and past diagnoses",
  "Current medicines": "Medicine names, doses and schedules",
  "Surgical history": "Procedures and dates",
  "Family history": "Condition and affected relative",
  "Blood pressure": "Systolic/diastolic in mmHg",
  "Temperature (°C)": "Measured temperature in °C",
  "Pulse (bpm)": "Beats per minute",
  "SpO₂ (%)": "Oxygen saturation in %",
  "Weight (kg)": "Weight in kilograms",
  "Height (cm)": "Height in centimeters",
  "Chief complaint": "Main concern and when it began",
  "History and exam": "Symptoms, history and examination findings",
  Assessment: "Clinical impression or diagnosis",
  Plan: "Treatment, tests and next steps",
  Reason: "Explain the reason",
  Correction: "Corrected information and context",
  Title: "Document name or type",
  Notes: "Relevant details about the document",
  Result: "Test name, result, units and date",
  Recipient: "Doctor, department or facility",
  Statement: "Enter the statement to appear on the certificate",
};
