package go.modules.speechaudio;

import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;

/** Joins real uncompressed WAV data; never estimates duration or fabricates audio. */
public final class WavAssembler {
  private static final long MAX_BYTES = 512L * 1024 * 1024;
  private WavAssembler() {}
  private static final class Part {
    final File file;
    final byte[] format;
    final long offset, length;
    Part(File file, byte[] format, long offset, long length) { this.file=file; this.format=format; this.offset=offset; this.length=length; }
  }
  public static void assemble(List<File> files, File output, BooleanSupplier cancelled) throws IOException {
    if (files.isEmpty()) throw new IOException("No WAV parts");
    List<Part> parts = new ArrayList<>();
    byte[] format = null;
    long total = 0;
    for (File file : files) {
      checkCancellation(cancelled);
      Part part = inspect(file);
      if (format == null) format = part.format;
      else if (!Arrays.equals(format, part.format)) throw new IOException("Inconsistent WAV format");
      total += part.length;
      if (total > MAX_BYTES) throw new IOException("WAV size limit");
      parts.add(part);
    }
    long paddedFormat = format.length + (format.length & 1);
    long riffSize = 4 + 8 + paddedFormat + 8 + total + (total & 1);
    try (RandomAccessFile target = new RandomAccessFile(output, "rw")) {
      target.setLength(0);
      target.writeBytes("RIFF"); writeLE(target, riffSize); target.writeBytes("WAVEfmt ");
      writeLE(target, format.length); target.write(format); if ((format.length & 1) != 0) target.write(0);
      target.writeBytes("data"); writeLE(target, total);
      byte[] buffer = new byte[16384];
      for (Part part : parts) {
        try (RandomAccessFile input = new RandomAccessFile(part.file, "r")) {
          input.seek(part.offset);
          long remaining = part.length;
          while (remaining > 0) {
            checkCancellation(cancelled);
            int read = input.read(buffer, 0, (int)Math.min(buffer.length, remaining));
            if (read < 0) throw new EOFException("Incomplete WAV data");
            target.write(buffer, 0, read); remaining -= read;
          }
        }
      }
      if ((total & 1) != 0) target.write(0);
    } catch (IOException | RuntimeException error) { output.delete(); throw error; }
  }
  private static Part inspect(File file) throws IOException {
    try (RandomAccessFile input = new RandomAccessFile(file, "r")) {
      if (!tag(input).equals("RIFF")) throw new IOException("Not RIFF");
      long declared = readLE(input) + 8;
      if (!tag(input).equals("WAVE") || declared > input.length()) throw new IOException("Invalid WAV header");
      byte[] format = null; long offset = -1, length = 0;
      while (input.getFilePointer() + 8 <= declared) {
        String chunk = tag(input); long size = readLE(input), start = input.getFilePointer();
        if (size > declared - start) throw new IOException("Invalid WAV chunk");
        if (chunk.equals("fmt ")) {
          if (size < 16 || size > 65536) throw new IOException("Invalid WAV format");
          format = new byte[(int)size]; input.readFully(format);
          int encoding = (format[0] & 255) | ((format[1] & 255) << 8);
          if (encoding != 1 && encoding != 3) throw new IOException("Compressed WAV not supported");
        } else if (chunk.equals("data") && offset < 0) { offset=start; length=size; }
        input.seek(start + size + (size & 1));
      }
      if (format == null || offset < 0 || length <= 0) throw new IOException("Missing WAV audio");
      int alignment = (format[12] & 255) | ((format[13] & 255) << 8);
      if (alignment <= 0 || length % alignment != 0) throw new IOException("Incomplete WAV frame");
      return new Part(file, format, offset, length);
    }
  }
  private static void checkCancellation(BooleanSupplier cancelled) throws InterruptedIOException {
    if (cancelled.getAsBoolean() || Thread.currentThread().isInterrupted()) throw new InterruptedIOException("Cancelled WAV assembly");
  }
  private static String tag(RandomAccessFile file) throws IOException {
    byte[] bytes = new byte[4]; file.readFully(bytes); return new String(bytes, java.nio.charset.StandardCharsets.US_ASCII);
  }
  private static long readLE(RandomAccessFile file) throws IOException { return Integer.toUnsignedLong(Integer.reverseBytes(file.readInt())); }
  private static void writeLE(RandomAccessFile file, long value) throws IOException { file.writeInt(Integer.reverseBytes((int)value)); }
}
