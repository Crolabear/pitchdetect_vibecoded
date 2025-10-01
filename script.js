class PitchDetector {
    constructor() {
        this.audioContext = null;
        this.mediaRecorder = null;
        this.recordedChunks = [];
        this.isRecording = false;
        this.chart = null;
        this.pitchData = [];
        this.timeData = [];
        this.currentAudioBlob = null;
        this.noteData = [];
        
        this.initializeChart();
        this.setupEventListeners();
    }

    setupEventListeners() {
        document.getElementById('audioFile').addEventListener('change', (e) => {
            const uploadBtn = document.getElementById('uploadBtn');
            uploadBtn.disabled = !e.target.files.length;
        });

        document.getElementById('uploadBtn').addEventListener('click', () => {
            this.analyzeUploadedFile();
        });

        document.getElementById('recordBtn').addEventListener('click', () => {
            this.startRecording();
        });

        document.getElementById('stopBtn').addEventListener('click', () => {
            this.stopRecording();
        });

        document.getElementById('playbackBtn').addEventListener('click', () => {
            this.playAudio();
        });

        document.getElementById('updateAnnotations').addEventListener('click', () => {
            this.updateAnnotations();
        });

        document.getElementById('showAnnotations').addEventListener('change', () => {
            this.updateAnnotations();
        });

        document.getElementById('annotationInterval').addEventListener('input', () => {
            if (this.pitchData.length > 0) {
                document.getElementById('updateAnnotations').disabled = false;
            }
        });
        
        document.getElementById('annotationInterval').addEventListener('change', () => {
            if (this.currentAudioBlob) {
                // Re-analyze with new interval
                this.analyzeAudioBlob(this.currentAudioBlob);
            }
        });
    }

    initializeChart() {
        const ctx = document.getElementById('pitchChart').getContext('2d');
        
        // Register the annotation plugin if available
        if (typeof window.ChartAnnotation !== 'undefined') {
            Chart.register(window.ChartAnnotation.default || window.ChartAnnotation);
        }
        
        this.chart = new Chart(ctx, {
            type: 'line',
            data: {
                labels: [],
                datasets: [{
                    label: 'Pitch (Hz)',
                    data: [],
                    borderColor: '#667eea',
                    backgroundColor: 'rgba(102, 126, 234, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    y: {
                        beginAtZero: false,
                        title: {
                            display: true,
                            text: 'Frequency (Hz)'
                        }
                    },
                    x: {
                        title: {
                            display: true,
                            text: 'Time (s)'
                        }
                    }
                },
                plugins: {
                    title: {
                        display: true,
                        text: 'Pitch Detection Over Time'
                    },
                    annotation: {
                        annotations: {}
                    }
                }
            }
        });
    }

    async startRecording() {
        try {
            // Check if getUserMedia is supported
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                throw new Error('getUserMedia is not supported in this browser');
            }

            console.log('Requesting microphone access...');
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false
                } 
            });
            
            console.log('Microphone access granted');
            
            // Initialize audio context
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
            
            // Resume audio context if suspended
            if (this.audioContext.state === 'suspended') {
                await this.audioContext.resume();
            }
            
            this.mediaRecorder = new MediaRecorder(stream, {
                mimeType: MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4'
            });
            this.recordedChunks = [];
            
            this.mediaRecorder.ondataavailable = (event) => {
                console.log('Data available:', event.data.size);
                if (event.data.size > 0) {
                    this.recordedChunks.push(event.data);
                }
            };
            
            this.mediaRecorder.onstop = () => {
                console.log('Recording stopped, processing...');
                const mimeType = this.mediaRecorder.mimeType || 'audio/webm';
                const blob = new Blob(this.recordedChunks, { type: mimeType });
                console.log('Created blob:', blob.size, 'bytes');
                this.currentAudioBlob = blob;
                
                // Stop all tracks to release microphone
                stream.getTracks().forEach(track => track.stop());
                
                this.analyzeAudioBlob(blob);
            };
            
            this.mediaRecorder.onerror = (event) => {
                console.error('MediaRecorder error:', event.error);
                document.getElementById('recordingStatus').textContent = 'Recording error';
            };
            
            this.mediaRecorder.start(100); // Collect data every 100ms
            this.isRecording = true;
            
            document.getElementById('recordBtn').disabled = true;
            document.getElementById('stopBtn').disabled = false;
            document.getElementById('recordingStatus').textContent = 'Recording...';
            
            console.log('Recording started');
            
        } catch (error) {
            console.error('Error starting recording:', error);
            let errorMessage = 'Error accessing microphone. ';
            
            if (error.name === 'NotAllowedError') {
                errorMessage += 'Please allow microphone access and try again.';
            } else if (error.name === 'NotFoundError') {
                errorMessage += 'No microphone found.';
            } else if (error.name === 'NotSupportedError') {
                errorMessage += 'Recording not supported in this browser.';
            } else {
                errorMessage += error.message;
            }
            
            alert(errorMessage);
            document.getElementById('recordingStatus').textContent = 'Recording failed';
        }
    }

    stopRecording() {
        if (this.mediaRecorder && this.isRecording) {
            console.log('Stopping recording...');
            this.mediaRecorder.stop();
            this.isRecording = false;
            
            document.getElementById('recordBtn').disabled = false;
            document.getElementById('stopBtn').disabled = true;
            document.getElementById('recordingStatus').textContent = 'Processing...';
        }
    }

    async analyzeUploadedFile() {
        const fileInput = document.getElementById('audioFile');
        const file = fileInput.files[0];
        
        if (!file) return;
        
        this.currentAudioBlob = file;
        this.analyzeAudioBlob(file);
    }

    async analyzeAudioBlob(blob) {
        try {
            if (!this.audioContext) {
                this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
            }
            
            const arrayBuffer = await blob.arrayBuffer();
            const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
            
            this.detectPitch(audioBuffer);
            this.enablePlayback();
            document.getElementById('recordingStatus').textContent = '';
            
        } catch (error) {
            console.error('Error analyzing audio:', error);
            alert('Error processing audio file.');
        }
    }

    detectPitch(audioBuffer) {
        const sampleRate = audioBuffer.sampleRate;
        const audioData = audioBuffer.getChannelData(0);
        const windowSize = 2048;
        const hopSize = 512;
        
        // Get the annotation interval for averaging
        const interval = parseFloat(document.getElementById('annotationInterval').value) || 1.0;
        
        // Collect all pitch data first
        const rawPitchData = [];
        const rawTimeData = [];
        
        for (let i = 0; i < audioData.length - windowSize; i += hopSize) {
            const window = audioData.slice(i, i + windowSize);
            const pitch = this.autocorrelationPitch(window, sampleRate);
            
            if (pitch > 0) {
                rawPitchData.push(pitch);
                rawTimeData.push(i / sampleRate);
            }
        }
        
        // Average the pitch data at specified intervals
        this.pitchData = [];
        this.timeData = [];
        this.noteData = [];
        
        if (rawPitchData.length === 0) return;
        
        const totalDuration = rawTimeData[rawTimeData.length - 1];
        const numIntervals = Math.ceil(totalDuration / interval);
        
        for (let intervalIndex = 0; intervalIndex < numIntervals; intervalIndex++) {
            const startTime = intervalIndex * interval;
            const endTime = (intervalIndex + 1) * interval;
            
            // Find all pitch values within this time interval
            const intervalPitches = [];
            for (let i = 0; i < rawTimeData.length; i++) {
                if (rawTimeData[i] >= startTime && rawTimeData[i] < endTime) {
                    intervalPitches.push(rawPitchData[i]);
                }
            }
            
            if (intervalPitches.length > 0) {
                // Calculate average pitch for this interval
                const avgPitch = intervalPitches.reduce((sum, pitch) => sum + pitch, 0) / intervalPitches.length;
                const note = this.frequencyToNote(avgPitch);
                
                this.pitchData.push(avgPitch);
                this.timeData.push(startTime + interval / 2); // Use middle of interval
                this.noteData.push(note);
            }
        }
        
        this.updateDisplay();
        this.updateChart();
        this.enableAnnotationControls();
    }

    autocorrelationPitch(buffer, sampleRate) {
        const minPeriod = Math.floor(sampleRate / 800); // 800 Hz max
        const maxPeriod = Math.floor(sampleRate / 80);  // 80 Hz min
        
        let bestCorrelation = 0;
        let bestPeriod = 0;
        
        for (let period = minPeriod; period < maxPeriod; period++) {
            let correlation = 0;
            
            for (let i = 0; i < buffer.length - period; i++) {
                correlation += buffer[i] * buffer[i + period];
            }
            
            if (correlation > bestCorrelation) {
                bestCorrelation = correlation;
                bestPeriod = period;
            }
        }
        
        return bestPeriod > 0 ? sampleRate / bestPeriod : 0;
    }

    updateDisplay() {
        if (this.pitchData.length === 0) return;
        
        // Calculate average pitch
        const avgPitch = this.pitchData.reduce((a, b) => a + b, 0) / this.pitchData.length;
        const note = this.frequencyToNote(avgPitch);
        
        document.getElementById('currentNote').textContent = note;
        document.getElementById('currentFreq').textContent = `${avgPitch.toFixed(2)} Hz`;
    }

    updateChart() {
        // Use musical notes as labels instead of time
        this.chart.data.labels = this.noteData.map((note, index) => 
            `${note} (${this.timeData[index].toFixed(1)}s)`
        );
        this.chart.data.datasets[0].data = this.pitchData;
        
        // Update chart options to better display notes
        this.chart.options.scales.x.title.text = 'Musical Notes (Time)';
        this.chart.options.plugins.title.text = 'Musical Notes and Frequencies Over Time';
        
        this.chart.update();
        this.updateAnnotations();
    }



    updateAnnotations() {
        if (!this.chart || this.pitchData.length === 0) return;

        const showAnnotations = document.getElementById('showAnnotations').checked;
        
        // Clear existing annotations
        this.chart.options.plugins.annotation = { annotations: {} };
        
        if (showAnnotations) {
            const annotations = {};
            
            // Add annotations for each data point since we're already averaging
            for (let i = 0; i < this.pitchData.length; i++) {
                const note = this.noteData[i];
                const frequency = this.pitchData[i];
                
                annotations[`note_${i}`] = {
                    type: 'label',
                    xValue: i, // Use index since we're using note labels
                    yValue: frequency,
                    backgroundColor: 'rgba(102, 126, 234, 0.9)',
                    borderColor: '#667eea',
                    borderWidth: 2,
                    borderRadius: 6,
                    content: [`${frequency.toFixed(1)}Hz`],
                    color: 'white',
                    font: {
                        size: 11,
                        weight: 'bold'
                    },
                    padding: 6,
                    position: 'center',
                    yAdjust: -25
                };
            }
            
            this.chart.options.plugins.annotation.annotations = annotations;
        }
        
        this.chart.update();
    }

    enableAnnotationControls() {
        document.getElementById('updateAnnotations').disabled = false;
    }

    frequencyToNote(frequency) {
        const A4 = 440;
        const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
        
        if (frequency <= 0) return '-';
        
        const semitoneOffset = Math.round(12 * Math.log2(frequency / A4));
        const octave = Math.floor((semitoneOffset + 9) / 12) + 4;
        const noteIndex = ((semitoneOffset % 12) + 12) % 12;
        
        return `${noteNames[noteIndex]}${octave}`;
    }

    enablePlayback() {
        const playbackBtn = document.getElementById('playbackBtn');
        playbackBtn.disabled = false;
    }

    playAudio() {
        if (!this.currentAudioBlob) return;
        
        const audioPlayer = document.getElementById('audioPlayer');
        const audioUrl = URL.createObjectURL(this.currentAudioBlob);
        
        audioPlayer.src = audioUrl;
        audioPlayer.play();
        
        // Clean up the URL after playing
        audioPlayer.onended = () => {
            URL.revokeObjectURL(audioUrl);
        };
    }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    new PitchDetector();
});