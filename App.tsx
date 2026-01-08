import React, { useState, useEffect, useCallback } from 'react';
import { TaskType, DailyTask, UserProgress } from './types';
import { generateTaskContent, gradeSubmission } from './services/geminiService';
import { AudioRecorder } from './components/AudioRecorder';
import { AudioPlayer } from './components/AudioPlayer';

// Mock Tasks Structure for daily rotation
const TASK_ROTATION = [
  [TaskType.READING, TaskType.LISTENING, TaskType.SPEAKING],
  [TaskType.WRITING, TaskType.READING, TaskType.SPEAKING],
  [TaskType.LISTENING, TaskType.WRITING, TaskType.READING],
];

const App: React.FC = () => {
  // --- State ---
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  // Progress State
  const [progress, setProgress] = useState<UserProgress>(() => {
    const saved = localStorage.getItem('elpac_progress');
    return saved ? JSON.parse(saved) : {
      currentDay: 1,
      completedDays: [],
      totalXP: 0,
      streak: 0,
      lastLoginDate: null
    };
  });

  // Current Session State
  const [activeTaskIndex, setActiveTaskIndex] = useState<number | null>(null);
  const [dailyTasks, setDailyTasks] = useState<DailyTask[]>([]);
  const [currentTaskContent, setCurrentTaskContent] = useState<any>(null);
  
  // Interaction State
  const [textAnswer, setTextAnswer] = useState("");
  const [mcqSelections, setMcqSelections] = useState<Record<string, number>>({});
  const [audioAnswer, setAudioAnswer] = useState<Blob | null>(null);
  const [feedback, setFeedback] = useState<{score: number, text: string} | null>(null);
  const [showCelebration, setShowCelebration] = useState(false);

  // --- Effects ---

  useEffect(() => {
    localStorage.setItem('elpac_progress', JSON.stringify(progress));
  }, [progress]);

  // --- Helpers ---

  const getDayPlan = (day: number) => {
    const rotationIndex = (day - 1) % TASK_ROTATION.length;
    const types = TASK_ROTATION[rotationIndex];
    return types.map(type => ({
      type,
      title: `${type.charAt(0) + type.slice(1).toLowerCase()} Practice`,
      description: `Daily ${type.toLowerCase()} exercise`,
      completed: false,
      content: {}
    }));
  };

  const startDay = async () => {
    const plan = getDayPlan(progress.currentDay);
    setDailyTasks(plan);
    setActiveTaskIndex(null); // Show overview first
    setFeedback(null);
  };

  const startTask = async (index: number) => {
    setLoading(true);
    setError(null);
    setFeedback(null);
    setTextAnswer("");
    setMcqSelections({});
    setAudioAnswer(null);
    
    try {
      const task = dailyTasks[index];
      // Generate content via Gemini
      const content = await generateTaskContent(progress.currentDay, task.type);
      
      setCurrentTaskContent(content);
      setActiveTaskIndex(index);
    } catch (err) {
      setError("Failed to load exercise. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const submitTask = async () => {
    if (activeTaskIndex === null) return;
    setLoading(true);
    
    const task = dailyTasks[activeTaskIndex];
    let score = 0;
    let feedbackText = "";

    try {
      if (task.type === TaskType.READING || task.type === TaskType.LISTENING) {
        // Auto-grade MCQs
        let correctCount = 0;
        const total = currentTaskContent.questions.length;
        
        currentTaskContent.questions.forEach((q: any, i: number) => {
           if (mcqSelections[q.id] === q.correctOption) correctCount++;
        });

        score = Math.round((correctCount / total) * 100);
        feedbackText = `You got ${correctCount} out of ${total} correct! Keep practicing to improve accuracy.`;
      } 
      else if (task.type === TaskType.WRITING) {
        const result = await gradeSubmission(TaskType.WRITING, currentTaskContent, textAnswer);
        score = result.score;
        feedbackText = result.feedback;
      }
      else if (task.type === TaskType.SPEAKING) {
        if (!audioAnswer) throw new Error("No audio recorded");
        const result = await gradeSubmission(TaskType.SPEAKING, currentTaskContent, audioAnswer);
        score = result.score;
        feedbackText = result.feedback;
      }

      setFeedback({ score, text: feedbackText });
      
      // Update Daily Tasks state
      const newTasks = [...dailyTasks];
      newTasks[activeTaskIndex] = {
        ...newTasks[activeTaskIndex],
        completed: true,
        score,
        feedback: feedbackText
      };
      setDailyTasks(newTasks);

      // Update XP
      setProgress(prev => ({
        ...prev,
        totalXP: prev.totalXP + score
      }));

    } catch (err) {
      console.error(err);
      setError("Failed to submit. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const completeDay = () => {
    setShowCelebration(true);
    setTimeout(() => {
        setShowCelebration(false);
        setProgress(prev => ({
            ...prev,
            currentDay: prev.currentDay + 1,
            completedDays: [...prev.completedDays, prev.currentDay]
        }));
        setDailyTasks([]);
        setActiveTaskIndex(null);
    }, 3000);
  };

  // --- Renderers ---

  const renderDashboard = () => {
    const isDayComplete = dailyTasks.length > 0 && dailyTasks.every(t => t.completed);

    return (
      <div className="max-w-4xl mx-auto p-6 space-y-8">
        {/* Header */}
        <div className="bg-white rounded-2xl p-8 shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-center space-y-4 md:space-y-0">
          <div>
            <h1 className="text-3xl font-bold text-slate-800">ELPAC Hero</h1>
            <p className="text-slate-500 mt-1">Day {progress.currentDay} of 60 • Level 6</p>
          </div>
          <div className="flex items-center space-x-6">
            <div className="text-center">
              <div className="text-2xl font-bold text-brand-600">{progress.totalXP}</div>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">XP Earned</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-accent-500">{progress.completedDays.length}</div>
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide">Days Done</div>
            </div>
          </div>
        </div>

        {/* Progress Map/Bar */}
        <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100">
           <div className="flex justify-between text-xs text-slate-400 mb-2">
             <span>Start</span>
             <span>Goal: Day 60</span>
           </div>
           <div className="h-4 bg-slate-100 rounded-full overflow-hidden">
             <div 
                className="h-full bg-gradient-to-r from-brand-400 to-brand-600 transition-all duration-1000"
                style={{ width: `${(progress.completedDays.length / 60) * 100}%` }}
             ></div>
           </div>
        </div>

        {/* Daily Tasks */}
        {dailyTasks.length === 0 ? (
           <div className="text-center py-12">
             <div className="bg-brand-50 w-24 h-24 rounded-full flex items-center justify-center mx-auto mb-6">
               <span className="text-4xl">🚀</span>
             </div>
             <h2 className="text-2xl font-bold text-slate-800 mb-2">Ready for Day {progress.currentDay}?</h2>
             <p className="text-slate-500 mb-8 max-w-md mx-auto">Spend 30 minutes today to master Reading, Writing, and Speaking.</p>
             <button 
                onClick={startDay}
                className="bg-brand-600 hover:bg-brand-700 text-white font-semibold py-4 px-10 rounded-full shadow-lg hover:shadow-xl transition-all transform hover:-translate-y-1"
             >
               Start Learning
             </button>
           </div>
        ) : (
          <div className="grid gap-4">
             <h2 className="text-xl font-bold text-slate-800 mb-2">Today's Missions</h2>
             {dailyTasks.map((task, idx) => (
                <button
                  key={idx}
                  disabled={task.completed}
                  onClick={() => startTask(idx)}
                  className={`relative p-6 rounded-xl border-2 text-left transition-all group ${
                    task.completed 
                      ? 'bg-emerald-50 border-emerald-200 cursor-default' 
                      : 'bg-white border-slate-100 hover:border-brand-300 hover:shadow-md'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                      <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                        task.completed ? 'bg-emerald-100 text-emerald-600' : 'bg-brand-50 text-brand-600'
                      }`}>
                         {task.type === TaskType.READING && '📖'}
                         {task.type === TaskType.WRITING && '✍️'}
                         {task.type === TaskType.LISTENING && '🎧'}
                         {task.type === TaskType.SPEAKING && '🗣️'}
                      </div>
                      <div>
                        <h3 className={`font-semibold ${task.completed ? 'text-emerald-900' : 'text-slate-800 group-hover:text-brand-700'}`}>
                            {task.title}
                        </h3>
                        <p className="text-sm text-slate-500">{task.description}</p>
                      </div>
                    </div>
                    {task.completed && (
                        <div className="flex flex-col items-end">
                            <span className="text-emerald-600 font-bold text-lg">{task.score} XP</span>
                            <span className="text-xs text-emerald-500">Completed</span>
                        </div>
                    )}
                    {!task.completed && (
                        <div className="text-slate-300 group-hover:text-brand-400">
                             <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                               <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                             </svg>
                        </div>
                    )}
                  </div>
                </button>
             ))}
             
             {isDayComplete && (
                <button 
                  onClick={completeDay}
                  className="mt-6 w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-4 rounded-xl shadow-lg transition-colors animate-bounce"
                >
                   Complete Day {progress.currentDay} & Collect Reward!
                </button>
             )}
          </div>
        )}
      </div>
    );
  };

  const renderActiveTask = () => {
    if (activeTaskIndex === null) return null;
    const task = dailyTasks[activeTaskIndex];
    const isSubmitted = !!feedback;

    return (
      <div className="max-w-3xl mx-auto p-4 md:p-8 h-screen flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <button onClick={() => setActiveTaskIndex(null)} className="text-slate-500 hover:text-slate-800 font-medium flex items-center">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-1" viewBox="0 0 20 20" fill="currentColor">
              <path fillRule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clipRule="evenodd" />
            </svg>
            Back to Dashboard
          </button>
          <span className="bg-brand-100 text-brand-700 px-3 py-1 rounded-full text-xs font-bold tracking-wide">
            {task.type}
          </span>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto pr-2 space-y-6 pb-20">
            
            {/* Passage / Context */}
            {(task.type === TaskType.READING || task.type === TaskType.LISTENING) && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                    <h3 className="text-lg font-bold text-slate-800 mb-4 border-b pb-2">
                        {task.type === TaskType.READING ? "Read the text below:" : "Listen carefully:"}
                    </h3>
                    
                    {task.type === TaskType.LISTENING && currentTaskContent?.audioBase64 && (
                        <div className="mb-6">
                            <AudioPlayer base64Audio={currentTaskContent.audioBase64} />
                        </div>
                    )}

                    {task.type === TaskType.READING && (
                        <p className="text-slate-700 leading-relaxed text-lg font-serif">
                            {currentTaskContent?.passage}
                        </p>
                    )}
                     {task.type === TaskType.LISTENING && isSubmitted && (
                         <div className="mt-4 p-4 bg-slate-50 rounded-lg">
                             <p className="text-xs text-slate-400 uppercase font-bold mb-1">Transcript</p>
                             <p className="text-slate-600 text-sm italic">{currentTaskContent?.passage}</p>
                         </div>
                     )}
                </div>
            )}

            {/* Questions / Interaction */}
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                
                {/* Writing Prompt */}
                {task.type === TaskType.WRITING && (
                    <div className="space-y-4">
                         <h3 className="text-lg font-bold text-slate-800">Writing Task</h3>
                         <div className="p-4 bg-brand-50 rounded-lg border border-brand-100">
                             <p className="text-brand-900 font-medium">{currentTaskContent?.prompt}</p>
                         </div>
                         {currentTaskContent?.imageUrl && (
                             <img 
                                src={`https://picsum.photos/seed/${currentTaskContent.imageUrl}/600/300`} 
                                alt="Prompt context"
                                className="w-full h-48 object-cover rounded-lg"
                             />
                         )}
                         <textarea
                            value={textAnswer}
                            onChange={(e) => setTextAnswer(e.target.value)}
                            disabled={isSubmitted}
                            placeholder="Type your answer here..."
                            className="w-full h-40 p-4 border border-slate-300 rounded-lg focus:ring-2 focus:ring-brand-500 focus:border-brand-500 transition-all resize-none"
                         />
                    </div>
                )}

                 {/* Speaking Prompt */}
                 {task.type === TaskType.SPEAKING && (
                    <div className="space-y-6 text-center">
                         <h3 className="text-lg font-bold text-slate-800">Speaking Task</h3>
                         <div className="p-4 bg-orange-50 rounded-lg border border-orange-100">
                             <p className="text-orange-900 font-medium text-lg">{currentTaskContent?.prompt}</p>
                         </div>
                         
                         <div className="py-8">
                             <AudioRecorder 
                                onRecordingComplete={setAudioAnswer} 
                                disabled={isSubmitted}
                             />
                         </div>
                    </div>
                )}

                {/* MCQ Questions */}
                {(task.type === TaskType.READING || task.type === TaskType.LISTENING) && currentTaskContent?.questions?.map((q: any, qIdx: number) => (
                    <div key={q.id} className="mb-8 last:mb-0">
                        <p className="font-semibold text-slate-800 mb-3">{qIdx + 1}. {q.text}</p>
                        <div className="space-y-2">
                            {q.options.map((opt: string, optIdx: number) => {
                                const isSelected = mcqSelections[q.id] === optIdx;
                                const isCorrect = q.correctOption === optIdx;
                                let btnClass = "border-slate-200 hover:bg-slate-50";
                                
                                if (isSubmitted) {
                                    if (isCorrect) btnClass = "bg-emerald-100 border-emerald-500 text-emerald-800 font-medium";
                                    else if (isSelected && !isCorrect) btnClass = "bg-red-100 border-red-500 text-red-800";
                                    else btnClass = "border-slate-100 opacity-60";
                                } else if (isSelected) {
                                    btnClass = "bg-brand-50 border-brand-500 text-brand-700";
                                }

                                return (
                                    <button
                                        key={optIdx}
                                        disabled={isSubmitted}
                                        onClick={() => setMcqSelections(prev => ({...prev, [q.id]: optIdx}))}
                                        className={`w-full text-left p-3 rounded-lg border transition-all ${btnClass}`}
                                    >
                                        <span className="inline-block w-6 text-slate-400">{String.fromCharCode(65 + optIdx)}.</span>
                                        {opt}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </div>

            {/* Feedback Section */}
            {feedback && (
                <div className={`p-6 rounded-xl border-l-4 shadow-sm animate-fade-in ${feedback.score >= 70 ? 'bg-emerald-50 border-emerald-500' : 'bg-amber-50 border-amber-500'}`}>
                    <div className="flex justify-between items-start mb-2">
                        <h4 className={`font-bold text-lg ${feedback.score >= 70 ? 'text-emerald-800' : 'text-amber-800'}`}>
                            {feedback.score >= 70 ? "Great Job! 🎉" : "Keep Practicing! 💪"}
                        </h4>
                        <span className={`px-3 py-1 rounded-full text-sm font-bold ${feedback.score >= 70 ? 'bg-emerald-200 text-emerald-800' : 'bg-amber-200 text-amber-800'}`}>
                            Score: {feedback.score}%
                        </span>
                    </div>
                    <p className="text-slate-700">{feedback.text}</p>
                </div>
            )}
        </div>

        {/* Footer Actions */}
        <div className="absolute bottom-0 left-0 w-full bg-white border-t p-4 flex justify-center shadow-[0_-4px_6px_-1px_rgba(0,0,0,0.05)]">
            {!isSubmitted ? (
                <button
                    onClick={submitTask}
                    disabled={loading || (task.type === TaskType.WRITING && !textAnswer) || (task.type === TaskType.SPEAKING && !audioAnswer) || ((task.type === TaskType.READING || task.type === TaskType.LISTENING) && Object.keys(mcqSelections).length !== currentTaskContent?.questions?.length)}
                    className="w-full max-w-md bg-brand-600 hover:bg-brand-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl shadow-md transition-all"
                >
                    {loading ? "Evaluating..." : "Check Answer"}
                </button>
            ) : (
                <button
                    onClick={() => setActiveTaskIndex(null)}
                    className="w-full max-w-md bg-slate-800 hover:bg-slate-900 text-white font-bold py-3 rounded-xl shadow-md transition-all"
                >
                    Continue
                </button>
            )}
        </div>
      </div>
    );
  };

  // --- Main Render ---

  if (showCelebration) {
    return (
        <div className="fixed inset-0 bg-brand-600 z-50 flex items-center justify-center text-white text-center p-8">
            <div className="animate-bounce">
                <div className="text-8xl mb-4">🏆</div>
                <h1 className="text-4xl font-bold mb-2">Day {progress.currentDay} Complete!</h1>
                <p className="text-xl opacity-90">You are one step closer to mastering ELPAC.</p>
            </div>
        </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans">
      {error && (
        <div className="bg-red-100 border-l-4 border-red-500 text-red-700 p-4 fixed top-4 right-4 z-50 shadow-lg max-w-sm rounded-r">
            <div className="flex justify-between">
                <p>{error}</p>
                <button onClick={() => setError(null)} className="font-bold">×</button>
            </div>
        </div>
      )}
      
      {loading && !activeTaskIndex && (
         <div className="fixed inset-0 bg-white/80 backdrop-blur-sm z-50 flex items-center justify-center">
             <div className="flex flex-col items-center">
                 <div className="w-12 h-12 border-4 border-brand-200 border-t-brand-600 rounded-full animate-spin mb-4"></div>
                 <p className="text-brand-600 font-medium animate-pulse">Preparing your personalized lesson...</p>
             </div>
         </div>
      )}

      {activeTaskIndex !== null ? renderActiveTask() : renderDashboard()}
    </div>
  );
};

export default App;
