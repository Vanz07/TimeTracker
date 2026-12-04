// Starts ringing as soon as the page opens. The background worker stops the
// alarm by closing this page, so there is nothing else to do here.
import { playAlarm } from '../lib/alarm-sound.js';

playAlarm();
