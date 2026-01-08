import React, { useEffect, useRef, useState } from 'react';

interface AudioPlayerProps {
  base64Audio: string;
}

export const AudioPlayer: React.FC<AudioPlayerProps> = ({ base64Audio }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
        setIsPlaying(false);
    }
  }, [base64Audio]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const src = `data:audio/mp3;base64,${base64Audio}`;

  return (
    <div className="w-full bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center space-x-4">
      <audio 
        ref={audioRef} 
        src={src} 
        onEnded={() => setIsPlaying(false)}
        className="hidden"
      />
      <button 
        onClick={togglePlay}
        className="flex-shrink-0 w-12 h-12 bg-brand-100 text-brand-600 rounded-full flex items-center justify-center hover:bg-brand-200 transition-colors"
      >
        {isPlaying ? (
           <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
             <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
           </svg>
        ) : (
          <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
          </svg>
        )}
      </button>
      <div className="flex-1">
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className={`h-full bg-brand-500 transition-all duration-300 ${isPlaying ? 'animate-pulse w-full' : 'w-0'}`} style={{width: isPlaying ? '100%' : '0%'}}></div>
        </div>
        <p className="text-xs text-slate-500 mt-2">Listen to the teacher</p>
      </div>
    </div>
  );
};
