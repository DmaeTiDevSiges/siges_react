# Localiza o JDK 21 e exporta JAVA_HOME. Uso (na raiz do projeto): . scripts/java21.sh
# Sem bash: também é carregado pelo sh do npm. O Gradle 8.14 não roda no Java 25.
siges_is_jdk21() {
    [ -x "$1/bin/javac" ] && grep -q '^JAVA_VERSION="21[."]' "$1/release" 2>/dev/null
}

siges_find_jdk21() {
    # 1) JAVA_HOME; 2) pacote do sistema; 3) baixado pelo Android Studio; 4) baixado pelo Gradle.
    for dir in "$JAVA_HOME" /usr/lib/jvm/* "$HOME"/.jdks/* "${GRADLE_USER_HOME:-$HOME/.gradle}"/jdks/*; do
        if siges_is_jdk21 "$dir"; then
            echo "$dir"
            return 0
        fi
    done
    return 1
}

if JAVA_HOME=$(siges_find_jdk21); then
    export JAVA_HOME
else
    echo "ERRO: Java 21 não encontrado. Instale: sudo apt install openjdk-21-jdk" >&2
    exit 1
fi
