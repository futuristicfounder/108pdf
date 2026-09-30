// 301 www.108pdf.com/* (and plain http) to https://108pdf.com/*, keeping path and query.
export default {
	fetch(request: Request): Response {
		const url = new URL(request.url);
		url.protocol = 'https:';
		url.hostname = '108pdf.com';
		return Response.redirect(url.toString(), 301);
	},
};
