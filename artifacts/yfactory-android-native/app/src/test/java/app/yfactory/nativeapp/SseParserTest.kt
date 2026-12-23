package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.remote.SseParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SseParserTest {

    @Test
    fun extractsDataPayloadAndIgnoresComments() {
        assertNull(SseParser.extractDataPayload(""))
        assertNull(SseParser.extractDataPayload(": keep-alive"))
        assertNull(SseParser.extractDataPayload("event: content_block_delta"))
        assertEquals("[DONE]", SseParser.extractDataPayload("data: [DONE]"))
        assertEquals("""{"ok":true}""", SseParser.extractDataPayload("""data: {"ok":true}"""))
    }

    @Test
    fun parsesGeminiDeltaSkippingThoughtParts() {
        val payload = """
            {
              "candidates": [{
                "content": {
                  "parts": [
                    {"text": "internal thought", "thought": true},
                    {"text": "Bonjour "},
                    {"text": "YFactory!"}
                  ]
                }
              }]
            }
        """.trimIndent()
        assertEquals("Bonjour YFactory!", SseParser.parseGeminiDelta(payload))
    }

    @Test
    fun parsesOpenAiCompatibleDelta() {
        val payload = """
            {
              "choices": [{
                "delta": {"content": "Streaming token"}
              }]
            }
        """.trimIndent()
        assertEquals("Streaming token", SseParser.parseOpenAiDelta(payload))
        assertNull(SseParser.parseOpenAiDelta("[DONE]"))
    }

    @Test
    fun parsesAnthropicContentBlockDelta() {
        val delta = """{"type":"content_block_delta","delta":{"type":"text_delta","text":"Salut Claude"}}"""
        val ping = """{"type":"ping"}"""
        assertEquals("Salut Claude", SseParser.parseAnthropicDelta(delta))
        assertNull(SseParser.parseAnthropicDelta(ping))
    }

    @Test
    fun parsesInlineAndHttpErrors() {
        val inlineErr = """{"error":{"message":"Quota exceeded"}}"""
        assertEquals("Quota exceeded", SseParser.parseInlineError(inlineErr))
        assertEquals("Invalid API key", SseParser.parseErrorBody("""{"error":{"message":"Invalid API key"}}"""))
    }
}
