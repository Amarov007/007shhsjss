import React, { useState } from 'react';
import { Mic, MicOff, Sparkles } from 'lucide-react';

interface VoiceSearchInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  onNotify: (msg: string) => void;
  className?: string;
}

export const VoiceSearchInput: React.FC<VoiceSearchInputProps> = ({
  value,
  onChange,
  placeholder = 'بحث عن عملة أو إشارة...',
  onNotify,
  className = '',
}) => {
  const [isListening, setIsListening] = useState(false);

  const handleToggleVoice = () => {
    const SpeechRecognition =
      (window as unknown as { SpeechRecognition?: any }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: any }).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      onNotify('متصفحك لا يدعم البحث الصوتي المباشر. يرجى الكتابة يدوياً.');
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = 'ar-SA';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
        onNotify('جاري الاستماع... تحدث بوضوح لطلب التحليل أو البحث.');
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        if (transcript) {
          onChange(transcript);
          onNotify(`تم رصد الصوت: "${transcript}"`);
        }
        setIsListening(false);
      };

      recognition.onerror = () => {
        setIsListening(false);
        onNotify('تعذر التقاط الصوت. حاول مرة أخرى.');
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch {
      setIsListening(false);
      onNotify('حدث خطأ في تشغيل الميكروفون.');
    }
  };

  return (
    <div className={`relative flex items-center ${className}`}>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`w-full pr-10 pl-11 py-2.5 rounded-full bg-white dark:bg-[#121216] border text-xs text-[#0F172A] dark:text-white placeholder:text-slate-400 focus:outline-none transition-colors ${
          isListening
            ? 'border-[#10B981] ring-2 ring-[#10B981]/20'
            : 'border-slate-200 dark:border-white/10 focus:border-[#0055FF]'
        }`}
      />
      <div className="absolute right-3.5 text-slate-400 pointer-events-none">
        <Sparkles className="w-4 h-4 text-[#0055FF]" />
      </div>
      <button
        type="button"
        onClick={handleToggleVoice}
        aria-label={isListening ? 'إيقاف الاستماع' : 'بحث صوتي'}
        className={`absolute left-2.5 p-1.5 rounded-full transition-all cursor-pointer ${
          isListening
            ? 'bg-[#10B981] text-white animate-pulse'
            : 'text-slate-500 hover:text-[#0055FF] hover:bg-slate-100 dark:hover:bg-white/10'
        }`}
      >
        {isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
      </button>
    </div>
  );
};
