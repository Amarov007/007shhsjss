import React from 'react';
import { evaluatePasswordStrength } from '../services/integrityGuard';

interface PasswordStrengthMeterProps {
  password: string;
}

export const PasswordStrengthMeter: React.FC<PasswordStrengthMeterProps> = ({ password }) => {
  if (!password) return null;
  const result = evaluatePasswordStrength(password);

  const barColors = {
    weak: 'bg-[#EF4444]',
    medium: 'bg-[#F59E0B]',
    strong: 'bg-[#10B981]',
  }[result.level];

  const textColors = {
    weak: 'text-[#EF4444]',
    medium: 'text-[#F59E0B]',
    strong: 'text-[#10B981]',
  }[result.level];

  return (
    <div className="space-y-1.5 pt-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-500 dark:text-[#94A3B8]">قوة كلمة المرور:</span>
        <span className={`font-bold ${textColors}`}>{result.label}</span>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={`h-1.5 rounded-full transition-colors ${
              step <= result.score ? barColors : 'bg-slate-200 dark:bg-white/10'
            }`}
          />
        ))}
      </div>
      {result.hints.length > 0 && result.level !== 'strong' && (
        <p className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
          لتحسين الأمان أضف: {result.hints.slice(0, 2).join(' · ')}
        </p>
      )}
    </div>
  );
};
