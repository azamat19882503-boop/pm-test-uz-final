import { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  forceReloadFresh,
  isChunkLoadError,
  tryRecoverFromChunkError,
} from '../lib/chunkRecovery.ts';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
  isRecoveringChunk: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
    isRecoveringChunk: false,
  };

  static getDerivedStateFromError(error: Error): State {
    const isChunk = isChunkLoadError(error);
    return {
      hasError: true,
      message: error.message || "Kutilmagan xatolik yuz berdi.",
      isRecoveringChunk: isChunk,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isChunkLoadError(error) && tryRecoverFromChunkError()) {
      return;
    }
    if (this.state.isRecoveringChunk) {
      this.setState({ isRecoveringChunk: false });
    }
    console.error('UI ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.state.isRecoveringChunk) {
        return (
          <div className="min-h-screen flex items-center justify-center bg-[#F4F7FC] px-6 py-12">
            <div className="text-center space-y-3">
              <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#2563EB] border-t-transparent animate-spin" />
              <p className="text-sm font-medium text-slate-600">Yuklanmoqda...</p>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F7F8FA] px-6 py-12">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h2 className="text-xl font-bold text-[#0F1B2D] mb-2">
              Sahifani yuklashda xatolik yuz berdi
            </h2>
            <p className="text-sm text-slate-600 mb-6 break-words">
              {this.state.message.startsWith('{')
                ? "Ma’lumotlar bazasiga murojaat qilishda ruxsat yoki tarmoq xatoligi yuz berdi."
                : this.state.message}
            </p>
            <button
              type="button"
              onClick={() => forceReloadFresh()}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap"
            >
              Sahifani yangilash
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
