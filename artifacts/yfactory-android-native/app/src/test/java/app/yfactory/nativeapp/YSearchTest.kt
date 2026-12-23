package app.yfactory.nativeapp

import app.yfactory.nativeapp.data.ysearch.CitationUtils
import app.yfactory.nativeapp.data.ysearch.DeepPageReader
import app.yfactory.nativeapp.data.ysearch.FollowUpParser
import app.yfactory.nativeapp.data.ysearch.LlmResearchPlanner
import app.yfactory.nativeapp.data.ysearch.QueryPlanner
import app.yfactory.nativeapp.data.ysearch.SafeUrlUtils
import app.yfactory.nativeapp.data.ysearch.WebDiscoveryClient
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class YSearchTest {

    @Test
    fun followUpParser_stripsStreamingPartialMarker() {
        val mid = "Voici la réponse.\n<!--YSEARCH_FOL"
        assertEquals("Voici la réponse.", FollowUpParser.stripFollowUpMarkerStreaming(mid))
    }

    @Test
    fun followUpParser_extractsThreeQuestionsAndCleansText() {
        val raw = """
            Résumé final [1][2].
            <!--YSEARCH_FOLLOWUPS
            ["Quelle option coûte le moins cher ?", "Quelles sont les limites mensuelles ?", "Y a-t-il des frais cachés ?"]
            YSEARCH_FOLLOWUPS-->
        """.trimIndent()
        val (clean, followUps) = FollowUpParser.extractFollowUpsAndCleanText(raw)
        assertEquals("Résumé final [1][2].", clean)
        assertEquals(3, followUps.size)
        assertEquals("Quelle option coûte le moins cher ?", followUps[0])
    }

    @Test
    fun queryPlanner_extractsNumberedEntitiesDynamically() {
        val prompt = """
            Compare les prix et limites de ces 4 outils :
            1. AlphaCloud
            2. BetaStore
            3. GammaDB
            4. DeltaHost
        """.trimIndent()
        val plan = QueryPlanner.buildDeterministicQueryPlan(prompt, "deep")
        assertEquals("fr", plan.language)
        assertTrue(plan.intent.pricing)
        assertTrue(plan.intent.limits)
        assertTrue(plan.entities.size >= 4)
        assertTrue(plan.subQueries.size >= 4)
    }

    @Test
    fun citationUtils_parsesClusters() {
        assertEquals(listOf(1, 2, 4), CitationUtils.parseCitationCluster("[1, 2][4]"))
        assertEquals(setOf(1, 3), CitationUtils.extractCitedIndices("Text [1] and [3] with `code [9]` and [link](https://example.com)"))
    }

    @Test
    fun safeUrlUtils_blocksPrivateAndNonWebUrls() {
        assertNull(SafeUrlUtils.sanitizePublicSearchUrl("http://127.0.0.1/secret"))
        assertNull(SafeUrlUtils.sanitizePublicSearchUrl("http://192.168.1.10/admin"))
        assertNull(SafeUrlUtils.sanitizePublicSearchUrl("javascript:alert(1)"))
        assertNotNull(SafeUrlUtils.sanitizePublicSearchUrl("https://example.com/pricing?utm_source=x"))
        assertEquals("example.com/pricing", SafeUrlUtils.normalizeCanonicalUrl("https://www.example.com/pricing/?utm_source=test#top"))
    }

    @Test
    fun deepPageReader_extractsTablesAndStratifiedPassages() {
        val html = """
            <html><head><title>Pricing Guide</title></head><body>
            <nav>Menu Home</nav>
            <h1>Pricing Tiers 2026</h1>
            <table>
              <tr><th>Plan</th><th>Price</th><th>Limit</th></tr>
              <tr><td>Free</td><td>$0/mo</td><td>500 MB</td></tr>
              <tr><td>Pro</td><td>$25/mo</td><td>50 GB</td></tr>
            </table>
            <p>Overage costs $0.10 per GB beyond included quota. Updated 2026-03-10.</p>
            </body></html>
        """.trimIndent()
        val (title, text) = DeepPageReader.extractStructuredTextFromHtml(html)
        assertEquals("Pricing Guide", title)
        assertTrue(text.contains("| Pro | $25/mo | 50 GB |"))
        val passages = DeepPageReader.rankPassagesWithBm25(text, "Pro pricing overage", maxPassages = 3, isPrimaryOfficial = true)
        assertTrue(passages.isNotEmpty())
        assertTrue(passages.first().text.contains("$25/mo"))
    }

    @Test
    fun llmPlanner_extractsJsonEvenWithThinkAndFences() {
        val raw = "<think>planning...</think>\n```json\n{\"domainContext\":\"cloud hosting\",\"entities\":[\"HostA\",\"HostB\"]}\n```"
        val obj = LlmResearchPlanner.extractJsonObject(raw)
        assertNotNull(obj)
        assertEquals("cloud hosting", obj?.get("domainContext")?.toString()?.trim('"'))
    }

    @Test
    fun webDiscovery_parsesDdgAndBlocksRetailHomonyms() {
        val html = """
            <a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fdocs">Example Docs</a>
            <a class="result__snippet">Official cloud API pricing $10/mo.</a>
        """.trimIndent()
        val results = WebDiscoveryClient.parseDuckDuckGoHtml(html, 5)
        assertEquals(1, results.size)
        assertEquals("https://example.com/docs", results[0].url)
        assertTrue(WebDiscoveryClient.isLikelyOffTopicHomonym("Sneakers", "https://shop.myshopify.com/shoes", "shop.myshopify.com", "Add to cart", "serverless cloud database"))
        assertFalse(WebDiscoveryClient.isLikelyOffTopicHomonym("Example Docs", "https://docs.example.com/api", "docs.example.com", "API limits $10/mo", "serverless cloud database"))
    }
}
