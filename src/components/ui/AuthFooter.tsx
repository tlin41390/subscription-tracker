import Link from "next/link";

export function AuthFooter({
  href,
  text,
  linkText,
}: {
  href: string;
  text: string;
  linkText: string;
}) {
  return (
    <p className="mt-6 text-center text-sm text-gray-600">
      {text}{" "}
      <Link
        href={href}
        className="font-medium text-scu-red underline hover:text-scu-red-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-scu-red"
      >
        {linkText}
      </Link>
    </p>
  );
}
