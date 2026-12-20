var box_client="aForkNewBeta";
var loader_platform="android-device";
var version_local_files=220130;
var version_local_js=1;
if(!window.console) console={};
if(!window.console.log)	console.log=function(a){};
var jsLoader={
	err:"",
	libs:[
		{name:"main",important:1,url:["http://192.168.1.82/forkplayer2/jsobf/load.js.php?from=android&token=213ee2b9a052664487e22145848f8913c97666c0"]},
	],
	loadstartinfo: function(s){
    	document.getElementById("startcmd").innerHTML=s;
    },
	exis:function(l){
		switch(l.name){
			case "main":
				return window.tomflight_fail;
			break;
		}
		return 0;
	},
	require:function(l){
		var c=this;
		if(l.require){
			if(!c.exis({name:l.require})){
				console.log("wait require for "+l.name);
				setTimeout(function(){
					console.log("refresh state require "+l.require);
					c.addlib(l);
				},1500);
				return 0;
			}
		}
		return 1;
	},
	addlib:function(l){
		var c=this;
		if(!c.exis(l)){
			if(c.require(l)){
				l["num"] = l.num||0;
				console.log("start "+l.name+" "+l.num);
				c.loadstartinfo("/js/load.js "+l.name+" / "+(l.num+1));
				var script   = document.createElement('script');
				script.type  = 'text/javascript';
				script.src   = l.url[l.num];
				script.onload =function(){
					clearTimeout(l.tout);
					l.ok=1;
					console.log("onload "+l.name);
				};
				script.onerror  =function(){
					console.log("err load "+l.name+" "+l.num);
					clearTimeout(l.tout);
					if(typeof l.url[++l.num]!="undefined") c.addlib(l);
				};
				document.getElementsByTagName('head')[0].appendChild(script);
				l.tout=setTimeout(function(){
					console.log("timeout "+l.name);
					if(typeof l.url[++l.num]!="undefined") c.addlib(l);
				},6500);
			}
		}
		else {
			console.log("exists "+l.name);

		}
	},
	adds:function(){
		var c=this;
		for(var i=0;i<c.libs.length;i++){
			c.addlib(c.libs[i]);
		}
	}
}
jsLoader.adds();
