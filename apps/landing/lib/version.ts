import pkg from "../package.json"

/** Current release, kept in step with the root package.json by scripts/bump-version.sh. */
export const CURRENT_VERSION: string = pkg.version
