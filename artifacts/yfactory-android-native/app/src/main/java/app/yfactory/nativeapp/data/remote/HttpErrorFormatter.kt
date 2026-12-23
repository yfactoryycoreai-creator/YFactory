package app.yfactory.nativeapp.data.remote

import java.io.IOException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import javax.net.ssl.SSLException

object HttpErrorFormatter {
    fun formatHttpError(providerName: String, code: Int, body: String?): String {
        val detail = SseParser.parseErrorBody(body)
        val base = when (code) {
            400 -> "Requête invalide (400) vers $providerName."
            401 -> "Clé API invalide ou expirée (401) pour $providerName. Vérifiez-la dans Clés API."
            403 -> "Accès refusé (403) par $providerName. Vérifiez les permissions ou le quota de votre clé."
            404 -> "Modèle ou endpoint introuvable (404) sur $providerName. Vérifiez l'ID du modèle."
            408 -> "Délai d'attente dépassé (408) auprès de $providerName."
            429 -> "Limite de requêtes atteinte (429) sur $providerName. Réessayez dans un instant."
            in 500..599 -> "Erreur serveur $providerName ($code). Réessayez bientôt."
            else -> "Erreur HTTP $code de $providerName."
        }
        return if (!detail.isNullOrBlank()) "$base\n$detail" else base
    }

    fun formatThrowable(providerName: String, error: Throwable): String {
        return when (error) {
            is UnknownHostException -> "Impossible de joindre $providerName. Vérifiez votre connexion Internet ou l'URL de base."
            is SocketTimeoutException -> "Connexion expirée avec $providerName. Réessayez."
            is SSLException -> "Erreur TLS/SSL avec $providerName: ${error.localizedMessage ?: "certificat invalide"}"
            is IOException -> "Erreur réseau ($providerName): ${error.localizedMessage ?: "connexion interrompue"}"
            else -> "Erreur ($providerName): ${error.localizedMessage ?: error::class.simpleName}"
        }
    }
}
