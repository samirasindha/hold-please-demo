// Which libraries to check. Swap these for your own.
import "dotenv/config";

// Libby: the library's short name in OverDrive's web addresses, and what to call it here
export const LIBBY = { houstonlibrary: "Houston", spl: "Seattle" };

// cloudLibrary: the name in ebook.yourcloudlibrary.com/library/NAME
export const CLOUD = { wmcl: "Waco" };

// A library that uses Biblionix, as in NAME.biblionix.com. It's read from .env and skipped when empty.
export const TOWN = /^[a-z0-9-]+$/i.test(process.env.TOWN_LIBRARY || "") ? process.env.TOWN_LIBRARY : "";
