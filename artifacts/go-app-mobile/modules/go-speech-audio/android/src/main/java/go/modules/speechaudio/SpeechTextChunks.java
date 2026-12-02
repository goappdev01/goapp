package go.modules.speechaudio;

import java.util.ArrayList;
import java.util.List;

/** Keeps every UTF-16 code unit while respecting the native per-utterance limit. */
public final class SpeechTextChunks {
  private SpeechTextChunks() {}
  public static List<String> split(String text, int limit) {
    if (limit < 2) throw new IllegalArgumentException("Speech chunk limit is too small");
    List<String> result = new ArrayList<>();
    int start = 0;
    while (start < text.length()) {
      int end = Math.min(start + limit, text.length());
      if (end < text.length()) {
        if (Character.isHighSurrogate(text.charAt(end - 1)) && Character.isLowSurrogate(text.charAt(end))) end--;
        for (int boundary = end - 1; boundary > start + limit / 2; boundary--) {
          if (Character.isWhitespace(text.charAt(boundary))) { end = boundary + 1; break; }
        }
      }
      result.add(text.substring(start, end)); start = end;
    }
    return result;
  }
}
